import type { OrcaRuntimeService } from '../../../../../orca-runtime'
import { getAppEnvironment } from '../../../../../../../shared/app-lifecycle/app-environment'
import { OrchestrationError } from '../../../../../orchestration/orchestration-error'
import {
  beginTurnImport,
  commitTurnImport,
  describeLatestTurn,
  readTurnChunk,
  writeTurnChunk,
  type ArchiveTurnRef
} from '../../../../../orchestration/workers/session-archive/session-archive-transfer'
import { SessionArchiveManifest } from '../../../../../orchestration/workers/session-archive/session-archive-manifest'

const CALL_TIMEOUT_MS = 60_000

/** One archive endpoint: this Orca (null) or a paired server by environment id. */
type ArchiveHost = string | null

type Described = { rootId: string; manifest: SessionArchiveManifest | null }

/**
 * Makes the newest whole archived turn of a Dispatch readable on `to`: nothing when both hosts
 * share one archive root, else a chunked copy through this Orca (the only side that dials both).
 * Every file is checked against the manifest on arrival; the turn is published whole.
 */
export async function relayLatestTurn(
  runtime: OrcaRuntimeService,
  ref: ArchiveTurnRef,
  from: ArchiveHost,
  to: ArchiveHost
): Promise<{ copied: boolean; turn: number }> {
  const source = await describe(runtime, from, ref)
  if (!source.manifest) {
    throw new OrchestrationError(
      'session_archive_missing',
      `No whole archived turn of Dispatch ${ref.dispatchId} is on its source. No effects were applied.`,
      { effectsApplied: false }
    )
  }
  const target = await describe(runtime, to, ref)
  const { manifest } = source
  if (target.rootId === source.rootId || target.manifest?.turn === manifest.turn) {
    return { copied: false, turn: manifest.turn }
  }
  const { importId } = await call<{ importId: string }>(runtime, to, 'ImportBegin', ref, () =>
    beginTurnImport(userData(), ref)
  )
  for (const file of manifest.files) {
    let offset = 0
    let eof = file.bytes === 0
    while (!eof) {
      const read = { ...ref, turn: manifest.turn, path: file.path, offset }
      const chunk = await call<{ contentBase64: string; eof: boolean }>(
        runtime,
        from,
        'Read',
        read,
        () => readTurnChunk(userData(), read)
      )
      const write = {
        ...ref,
        importId,
        path: file.path,
        offset,
        contentBase64: chunk.contentBase64
      }
      await call(runtime, to, 'ImportChunk', write, () => writeTurnChunk(userData(), write))
      offset += Buffer.byteLength(chunk.contentBase64, 'base64')
      eof = chunk.eof
    }
  }
  const commit = { ...ref, importId, manifest }
  await call(runtime, to, 'ImportCommit', commit, () => commitTurnImport(userData(), commit))
  return { copied: true, turn: manifest.turn }
}

/** The first host that can read a whole archived turn of the Dispatch. */
export async function archiveHolder(
  runtime: OrcaRuntimeService,
  ref: ArchiveTurnRef,
  hosts: readonly ArchiveHost[]
): Promise<ArchiveHost> {
  for (const host of hosts) {
    const described = await describe(runtime, host, ref).catch(() => null)
    if (described?.manifest) {
      return host
    }
  }
  throw new OrchestrationError(
    'session_archive_missing',
    `No reachable host holds an archived turn of Dispatch ${ref.dispatchId}. No effects were applied.`,
    { effectsApplied: false }
  )
}

async function describe(
  runtime: OrcaRuntimeService,
  host: ArchiveHost,
  ref: ArchiveTurnRef
): Promise<Described> {
  const answer = await call<{ rootId: string; manifest: unknown }>(
    runtime,
    host,
    'Describe',
    ref,
    () => describeLatestTurn(userData(), ref)
  )
  const manifest = answer.manifest === null ? null : SessionArchiveManifest.parse(answer.manifest)
  return { rootId: answer.rootId, manifest }
}

async function call<T>(
  runtime: OrcaRuntimeService,
  host: ArchiveHost,
  step: 'Describe' | 'Read' | 'ImportBegin' | 'ImportChunk' | 'ImportCommit',
  params: object,
  local: () => Promise<unknown>
): Promise<T> {
  const answer: unknown =
    host === null
      ? await local()
      : await runtime.callOrchestrationWorkerServer(
          host,
          `orchestration.sessionArchive${step}`,
          params,
          CALL_TIMEOUT_MS
        )
  if (typeof answer !== 'object' || answer === null) {
    throw new Error(`The session archive ${step.toLowerCase()} answered nothing.`)
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: each step's answer shape is fixed by its handler in session-archive-transfer-methods.ts.
  return answer as T
}

function userData(): string {
  return getAppEnvironment().getPath('userData')
}
