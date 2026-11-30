import { readFileSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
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

// A stalled refresh lets the cached deadline pass, which fences: the safe direction.
const LEASE_REFRESH_MS = 500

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

/** `unreadable`: missing or half-written; a refresh keeps the last good reading, whose deadline still expires. */
type LeaseReading = { deadlineUnixMs: number } | { refusal: string } | { unreadable: string }

/** What the lease file says about `epoch`: its renew deadline, or why this process may not act for it. */
export function readLeaseText(text: string | undefined, epoch: number): LeaseReading {
  if (text === undefined) {
    return { unreadable: 'the lease file is missing' }
  }
  let parsed: z.infer<typeof LeaseFile>
  try {
    const result = LeaseFile.safeParse(JSON.parse(text))
    if (!result.success) {
      return { unreadable: 'the lease file is malformed' }
    }
    parsed = result.data
  } catch {
    return { unreadable: 'the lease file is malformed' }
  }
  return parsed.epoch === epoch
    ? { deadlineUnixMs: parsed.renewDeadlineUnixMs }
    : { refusal: `the lease file names term ${parsed.epoch}` }
}

/** Why this process may not act now, or undefined while it still leads. */
export function leaseRefusal(reading: LeaseReading, nowUnixMs: number): string | undefined {
  if ('refusal' in reading) {
    return reading.refusal
  }
  if ('unreadable' in reading) {
    return reading.unreadable
  }
  return nowUnixMs < reading.deadlineUnixMs ? undefined : 'the lease renew deadline passed'
}

let selfFenceExit: Exit = (code) => process.exit(code)
let leaseHeldNow: (() => boolean) | undefined
let leaseRecheckFile: string | undefined
let lastRecheckUnixMs = 0
const RECHECK_MIN_SPACING_MS = 1_000

/** Asks the election to re-read the Lease now (it watches this file) instead of at its next renew; at most once a
 *  second, so a misbehaving host can't drive it on every call. */
export function requestCoordinatorLeaseRecheck(): void {
  const nowUnixMs = Date.now()
  if (leaseRecheckFile && nowUnixMs - lastRecheckUnixMs >= RECHECK_MIN_SPACING_MS) {
    lastRecheckUnixMs = nowUnixMs
    writeFile(leaseRecheckFile, `${nowUnixMs}\n`).catch((error: unknown) => {
      console.error('[orchestration] Could not ask for a lease re-check', error)
    })
  }
}

/** True while an elected replica's lease is still valid: the election, not a host's word, decides who leads. */
export function coordinatorLeaseHeld(): boolean {
  return leaseHeldNow?.() ?? false
}

/**
 * Stops this replica at once: it must not send one more call for a term it no longer holds. In-flight writes of this
 * process (an archive copy, a mail ack) are cut; SQLite's WAL keeps every committed transaction.
 */
export function selfFenceCoordinator(reason: string): never {
  console.error(
    `[orchestration] Coordinator term ${configuredCoordinatorEpoch() ?? '?'} is no longer the leader (${reason}); exiting so this replica restarts as a standby.`
  )
  return selfFenceExit(COORDINATOR_SELF_FENCE_EXIT_CODE)
}

function readTextSync(path: string): string | undefined {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return undefined
  }
}

/**
 * Applies the term once per process. Only `orca serve` (orcad) calls this: a CLI started inside the coordinator pod
 * inherits the same environment and must never stamp a term. Returns undefined for a coordinator without terms.
 */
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
  // Once at startup; afterwards the file is re-read off the request path and sends compare against the cache.
  let reading = leaseFile ? readLeaseText(readTextSync(leaseFile), epoch) : undefined
  if (leaseFile) {
    const refresh = (next: LeaseReading) => {
      reading = 'unreadable' in next && reading && 'deadlineUnixMs' in reading ? reading : next
    }
    const timer = setInterval(() => {
      // Also when idle: a replica that lost its term exits now, not at its next host call.
      const refusal = reading && leaseRefusal(reading, now())
      if (refusal) {
        selfFenceCoordinator(refusal)
      }
      readFile(leaseFile, 'utf8').then(
        (text) => refresh(readLeaseText(text, epoch)),
        () => refresh(readLeaseText(undefined, epoch))
      )
    }, LEASE_REFRESH_MS)
    timer.unref()
  }
  leaseRecheckFile = leaseFile ? `${leaseFile}.recheck` : undefined
  leaseHeldNow = () => reading !== undefined && leaseRefusal(reading, now()) === undefined
  configureCoordinatorTerm({
    epoch,
    assertLeader: () => {
      const refusal = reading && leaseRefusal(reading, now())
      if (refusal) {
        selfFenceCoordinator(refusal)
      }
    }
  })
  return settings
}
