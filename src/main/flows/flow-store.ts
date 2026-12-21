import { chmod, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { renameFileWithWindowsRetryAsync } from '../../shared/file-write/windows-retry-file-operations'
import type { Flow, FlowInput } from '../../shared/flows/flow-definition'
import type { FlowRunRecord } from '../../shared/flows/flow-run-types'

/** Past runs kept per flow; older ones drop off the list, their Runs stay in orchestration. */
const RUNS_KEPT_PER_FLOW = 20

type FlowFile = { version: 1; flows: Flow[]; runs: FlowRunRecord[] }

export function flowStoreFile(userDataPath: string): string {
  return join(userDataPath, 'flows.json')
}

function isFlow(value: unknown): value is Flow {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof Reflect.get(value, 'id') === 'string' &&
    Array.isArray(Reflect.get(value, 'steps'))
  )
}

function isRunRecord(value: unknown): value is FlowRunRecord {
  const attempts: unknown =
    typeof value === 'object' && value ? Reflect.get(value, 'attempts') : null
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof Reflect.get(value, 'id') === 'string' &&
    Array.isArray(Reflect.get(value, 'steps')) &&
    typeof attempts === 'object' &&
    attempts !== null
  )
}

function listIn(parsed: unknown, key: 'flows' | 'runs'): unknown[] {
  const list: unknown = typeof parsed === 'object' && parsed ? Reflect.get(parsed, key) : null
  return Array.isArray(list) ? list : []
}

async function writePrivateFileAtomically(file: string, text: string): Promise<void> {
  const temp = `${file}.${randomUUID()}.tmp`
  try {
    await writeFile(temp, text, { flag: 'wx', mode: 0o600 })
    if (process.platform !== 'win32') {
      await chmod(temp, 0o600)
    }
    await renameFileWithWindowsRetryAsync(temp, file)
  } catch (error) {
    await rm(temp, { force: true }).catch(() => {})
    throw error
  }
}

/** Flows and their runs in one small JSON file beside the orchestration database. Reads come from
 *  memory once `ready()` has loaded it; writes are queued in order. */
export class FlowStore {
  private data: FlowFile | null = null
  private loading: Promise<void> | null = null
  private writing: Promise<void> = Promise.resolve()

  constructor(private readonly file: string) {}

  ready(): Promise<void> {
    this.loading ??= this.read()
    return this.loading
  }

  private async read(): Promise<void> {
    let parsed: unknown = null
    try {
      parsed = JSON.parse(await readFile(this.file, 'utf-8'))
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) {
        console.warn(
          '[flows] could not read flows.json; keeping it aside and starting empty',
          error
        )
        await rename(this.file, `${this.file}.corrupt-${Date.now()}`).catch(() => {})
      }
    }
    this.data = {
      version: 1,
      flows: listIn(parsed, 'flows').filter(isFlow),
      runs: listIn(parsed, 'runs').filter(isRunRecord)
    }
  }

  private load(): FlowFile {
    if (!this.data) {
      throw new Error('Flows are still loading.')
    }
    return this.data
  }

  private persist(): void {
    const text = JSON.stringify(this.load(), null, 2)
    this.writing = this.writing
      .then(() => writePrivateFileAtomically(this.file, text))
      .catch((error: unknown) => console.warn('[flows] could not save flows.json', error))
  }

  listFlows(): Flow[] {
    return [...this.load().flows].sort((a, b) => b.updatedAt - a.updatedAt)
  }

  getFlow(id: string): Flow | undefined {
    return this.load().flows.find((flow) => flow.id === id)
  }

  saveFlow(id: string | undefined, input: FlowInput, now = Date.now()): Flow {
    const data = this.load()
    const existing = id ? data.flows.find((flow) => flow.id === id) : undefined
    if (id && !existing) {
      throw new Error('This flow no longer exists.')
    }
    const flow: Flow = {
      ...input,
      id: existing?.id ?? `flow_${randomUUID()}`,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now
    }
    data.flows = [flow, ...data.flows.filter((entry) => entry.id !== flow.id)]
    this.persist()
    return flow
  }

  deleteFlow(id: string): void {
    const data = this.load()
    data.flows = data.flows.filter((flow) => flow.id !== id)
    data.runs = data.runs.filter((run) => run.flowId !== id)
    this.persist()
  }

  listRuns(flowId?: string): FlowRunRecord[] {
    const runs = this.load().runs.filter((run) => !flowId || run.flowId === flowId)
    return runs.sort((a, b) => b.createdAt - a.createdAt)
  }

  getRun(id: string): FlowRunRecord | undefined {
    return this.load().runs.find((run) => run.id === id)
  }

  addRun(run: FlowRunRecord): void {
    const data = this.load()
    const ofFlow = data.runs.filter((entry) => entry.flowId === run.flowId)
    const dropped = new Set(
      ofFlow
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(RUNS_KEPT_PER_FLOW - 1)
        .map((entry) => entry.id)
    )
    data.runs = [run, ...data.runs.filter((entry) => !dropped.has(entry.id))]
    this.persist()
  }

  /** Applies `change` to the stored run and writes it; returns the updated record. */
  updateRun(id: string, change: (run: FlowRunRecord) => void): FlowRunRecord {
    const run = this.getRun(id)
    if (!run) {
      throw new Error('This flow run no longer exists.')
    }
    change(run)
    this.persist()
    return run
  }
}
