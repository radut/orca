import { readFileSync } from 'node:fs'
import { z } from 'zod'
import {
  COORDINATOR_SELF_FENCE_EXIT_CODE,
  configureCoordinatorTerm,
  configuredCoordinatorEpoch,
  isCoordinatorEpoch
} from '../../../../../shared/remote-runtime/rpc/coordinator-epoch'

/** This process's leader term; set by whatever elects the leader (a constant for a single replica). */
export const ORCA_COORDINATOR_EPOCH_ENV = 'ORCA_COORDINATOR_EPOCH'
/** Optional: a file the leader election keeps current with this term's renew deadline. */
export const ORCA_COORDINATOR_LEASE_FILE_ENV = 'ORCA_COORDINATOR_LEASE_FILE'
/** Optional: where to report which hosts learned this term at startup. */
export const ORCA_COORDINATOR_ANNOUNCE_FILE_ENV = 'ORCA_COORDINATOR_ANNOUNCE_FILE'

const LeaseFile = z.object({
  epoch: z.number().int().positive(),
  renewDeadlineUnixMs: z.number().int().positive()
})

export type CoordinatorTermSettings = {
  epoch: number
  leaseFile?: string
  announceFile?: string
}

type Exit = (code: number) => never

/** Reads the term settings; a malformed value refuses startup rather than coordinating without a fence. */
export function readCoordinatorTermSettings(
  env: NodeJS.ProcessEnv
): CoordinatorTermSettings | undefined {
  const raw = env[ORCA_COORDINATOR_EPOCH_ENV]?.trim()
  if (!raw) {
    return undefined
  }
  const epoch = /^\d+$/.test(raw) ? Number(raw) : Number.NaN
  if (!isCoordinatorEpoch(epoch)) {
    throw new Error(`${ORCA_COORDINATOR_EPOCH_ENV} must be a positive integer, got "${raw}".`)
  }
  const leaseFile = env[ORCA_COORDINATOR_LEASE_FILE_ENV]?.trim() || undefined
  const announceFile = env[ORCA_COORDINATOR_ANNOUNCE_FILE_ENV]?.trim() || undefined
  return { epoch, leaseFile, announceFile }
}

/** Why this process may not act for `epoch` now, or undefined while it still leads. */
export function leaseFileRefusal(
  leaseFile: string,
  epoch: number,
  nowUnixMs: number,
  read: (path: string) => string = (path) => readFileSync(path, 'utf8')
): string | undefined {
  let text: string
  try {
    text = read(leaseFile)
  } catch {
    return 'the lease file is missing'
  }
  let parsed: z.infer<typeof LeaseFile>
  try {
    const result = LeaseFile.safeParse(JSON.parse(text))
    if (!result.success) {
      return 'the lease file is malformed'
    }
    parsed = result.data
  } catch {
    return 'the lease file is malformed'
  }
  if (parsed.epoch !== epoch) {
    return `the lease file names term ${parsed.epoch}`
  }
  return nowUnixMs < parsed.renewDeadlineUnixMs ? undefined : 'the lease renew deadline passed'
}

let selfFenceExit: Exit = (code) => process.exit(code)

/** Stops this replica at once: it must not send one more call for a term it no longer holds. */
export function selfFenceCoordinator(reason: string): never {
  console.error(
    `[orchestration] Coordinator term ${configuredCoordinatorEpoch() ?? '?'} is no longer the leader (${reason}); exiting so this replica restarts as a standby.`
  )
  return selfFenceExit(COORDINATOR_SELF_FENCE_EXIT_CODE)
}

/** Applies the term once per process; returns the settings, or undefined for a coordinator without terms. */
export function installCoordinatorTermFromEnv(
  env: NodeJS.ProcessEnv = process.env,
  options: { exit?: Exit; now?: () => number } = {}
): CoordinatorTermSettings | undefined {
  const settings = readCoordinatorTermSettings(env)
  if (!settings) {
    return undefined
  }
  if (options.exit) {
    selfFenceExit = options.exit
  }
  const now = options.now ?? Date.now
  const { epoch, leaseFile } = settings
  configureCoordinatorTerm({
    epoch,
    assertLeader: leaseFile
      ? () => {
          const refusal = leaseFileRefusal(leaseFile, epoch, now())
          if (refusal) {
            selfFenceCoordinator(refusal)
          }
        }
      : undefined
  })
  return settings
}
