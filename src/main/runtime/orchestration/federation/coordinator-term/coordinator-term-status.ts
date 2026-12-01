import { watch } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { basename, dirname } from 'node:path'
import { z } from 'zod'
import { lazyZodSchema } from '../../../../../shared/schema/lazy-zod-schema'

/** Optional: a file the leader election keeps current with this replica set's state (the dashboard's view). */
export const ORCA_COORDINATOR_STATUS_FILE_ENV = 'ORCA_COORDINATOR_STATUS_FILE'

const StatusFile = lazyZodSchema(() =>
  z.object({
    replicaId: z.string().min(1).max(253),
    leader: z.string().min(1).max(253).nullable(),
    leaderSince: z.string().max(64).nullable(),
    lastTakeoverAt: z.string().max(64).nullable(),
    replicaLagMs: z.number().int().nonnegative().nullable(),
    epoch: z.number().int().positive().nullable()
  })
)

export type CoordinatorTermReplicaStatus =
  | ({ mode: 'ha' } & z.infer<typeof StatusFile>)
  | { mode: 'unavailable' }

let current: CoordinatorTermReplicaStatus | undefined

/** This replica set as the election reports it; undefined when this process is not an elected replica. */
export function coordinatorTermReplicaStatus(): CoordinatorTermReplicaStatus | undefined {
  return current
}

/** Follows the status file with a watch (no polling); a missing or malformed file reads as unavailable. */
export function watchCoordinatorStatusFile(statusFile: string): void {
  current = { mode: 'unavailable' }
  const reread = () => {
    readFile(statusFile, 'utf8').then(
      (text) => {
        try {
          const parsed = StatusFile.safeParse(JSON.parse(text))
          current = parsed.success ? { mode: 'ha', ...parsed.data } : { mode: 'unavailable' }
        } catch {
          current = { mode: 'unavailable' }
        }
      },
      () => {
        current = { mode: 'unavailable' }
      }
    )
  }
  const name = basename(statusFile)
  watch(dirname(statusFile), { persistent: false }, (_event, changed) => {
    if (changed === name) {
      reread()
    }
  }).on('error', (error) => {
    console.error('[orchestration] Coordinator status file watch failed', error)
  })
  reread()
}
