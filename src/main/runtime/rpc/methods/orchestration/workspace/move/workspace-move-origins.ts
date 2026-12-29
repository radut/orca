import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { dirname, join } from 'node:path'
import { getAppEnvironment } from '../../../../../../../shared/app-lifecycle/app-environment'
import { WorkspaceMoveOriginParams } from '../../../../../../../shared/rpc-contract/orchestration/orchestration-workspace-move-params'
import { refuseWhenWorkerFleetOff } from '../../../../../orchestration/federation/worker-fleet-switch'
import { defineOrchestrationMethod } from '../../access/orchestration-method-access'
import { MOVE_TO_HERE } from '../../worker/move/worker-move-plan'

// Oldest entries go first; a workspace moved this long ago is rarely brought back.
const MAX_ORIGINS = 500

/** Host (environment id or `here`) and workspace id there → the host it first moved from. */
type Origins = Record<string, string>

const key = (host: string, worktreeId: string): string => `${host}\0${worktreeId}`

function originsFile(): string {
  return join(
    getAppEnvironment().getPath('userData'),
    'session-archive',
    'workspace-move-origins.json'
  )
}

async function readOrigins(): Promise<Origins> {
  try {
    const parsed: unknown = JSON.parse(await readFile(originsFile(), 'utf8'))
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? Object.fromEntries(
          Object.entries(parsed).filter(
            (entry): entry is [string, string] => typeof entry[1] === 'string'
          )
        )
      : {}
  } catch {
    return {}
  }
}

async function writeOrigins(origins: Origins): Promise<void> {
  const file = originsFile()
  await mkdir(dirname(file), { recursive: true })
  const temp = `${file}.${randomUUID()}.tmp`
  const kept = Object.entries(origins).slice(-MAX_ORIGINS)
  await writeFile(temp, JSON.stringify(Object.fromEntries(kept)), { mode: 0o600 })
  await rename(temp, file)
}

let writes: Promise<void> = Promise.resolve()

/**
 * A landed move: the rebuilt workspace remembers where it first came from, so it can be brought
 * back. Moving it there again ends the trail; moving it on keeps the first origin.
 */
export function recordWorkspaceMoveOrigin(move: {
  from: string | null
  worktreeId: string
  to: string | null
  movedWorktreeId: string
}): Promise<void> {
  const from = move.from ?? MOVE_TO_HERE
  const to = move.to ?? MOVE_TO_HERE
  // Why: a failed write must not stop later moves from being recorded.
  writes = writes
    .catch(() => undefined)
    .then(async () => {
      const origins = await readOrigins()
      const origin = origins[key(from, move.worktreeId)] ?? from
      delete origins[key(from, move.worktreeId)]
      if (origin !== to) {
        origins[key(to, move.movedWorktreeId)] = origin
      }
      await writeOrigins(origins)
    })
  return writes.catch(() => undefined)
}

export const ORCHESTRATION_WORKSPACE_ORIGIN_METHODS = [
  defineOrchestrationMethod({
    name: 'orchestration.workspaceMoveOrigin',
    access: { kind: 'localOnly', targets: {} },
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'execution-host', teammate: 'refused' },
    params: WorkspaceMoveOriginParams,
    handler: async (params, { runtime }) => {
      refuseWhenWorkerFleetOff(runtime, 'Moving a workspace')
      await writes.catch(() => undefined)
      const origins = await readOrigins()
      return { origin: origins[key(params.from ?? MOVE_TO_HERE, params.worktree)] ?? null }
    }
  })
]
