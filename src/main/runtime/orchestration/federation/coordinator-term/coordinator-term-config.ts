import { watch } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { basename, dirname } from 'node:path'
import { z } from 'zod'
import { lazyZodSchema } from '../../../../../shared/schema/lazy-zod-schema'
import { RemoteRuntimeClientError } from '../../../../../shared/remote-runtime/remote-runtime-client-error'
import { coordinatorTermFence, coordinatorTermFixMessage } from './coordinator-term-fence'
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

const LeaseFile = lazyZodSchema(() =>
  z.object({
    epoch: z.number().int().positive(),
    renewDeadlineUnixMs: z.number().int().positive()
  })
)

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
let hasElection = false

/** True when an election (a lease file) stands behind this term; a single coordinator has a fixed term and none. */
export function coordinatorHasElection(): boolean {
  return hasElection
}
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

const LEASE_PENDING = 'the lease file has not been read yet'
// setTimeout fires at once beyond this; a deadline that far out is re-armed by the next write anyway.
const MAX_TIMER_MS = 2_147_483_647

/**
 * Keeps the lease reading current without polling: the election rewrites the file at least every 500 ms, a watch
 * re-reads it on change, and a timer set to the current deadline fences this process the moment it passes. If
 * the watch stalls, the deadline still passes and fences, which is the safe direction.
 */
function watchLeaseFile(leaseFile: string, epoch: number, now: () => number) {
  let reading: LeaseReading | undefined
  let deadlineTimer: NodeJS.Timeout | undefined
  const apply = (next: LeaseReading) => {
    // A missing or half-written file keeps the last good reading; its deadline still expires on its own.
    const keepLastGood =
      'unreadable' in next && reading !== undefined && 'deadlineUnixMs' in reading
    reading = keepLastGood && reading ? reading : next
    clearTimeout(deadlineTimer)
    const refusal = leaseRefusal(reading, now())
    // Only a fresh read decides: an unreadable file at startup (no good reading yet) waits for the next write.
    if (refusal && !('unreadable' in reading)) {
      selfFenceCoordinator(refusal)
    }
    if ('deadlineUnixMs' in reading) {
      // Re-read when the deadline comes instead of trusting the cache: after a main-thread stall the timer runs
      // before the queued watch events, and the file may already carry a later deadline.
      deadlineTimer = setTimeout(
        reread,
        Math.max(0, Math.min(reading.deadlineUnixMs - now(), MAX_TIMER_MS))
      )
      deadlineTimer.unref()
    }
  }
  const reread = () => {
    readFile(leaseFile, 'utf8').then(
      (text) => apply(readLeaseText(text, epoch)),
      () => apply(readLeaseText(undefined, epoch))
    )
  }
  const name = basename(leaseFile)
  watch(dirname(leaseFile), { persistent: false }, (_event, changed) => {
    if (changed === name) {
      reread()
    }
  }).on('error', (error) => {
    console.error(
      '[orchestration] Lease file watch failed; the deadline will fence this replica',
      error
    )
  })
  reread()
  return {
    refusal: (): string | undefined =>
      reading === undefined ? LEASE_PENDING : leaseRefusal(reading, now()),
    reread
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
  const lease = leaseFile ? watchLeaseFile(leaseFile, epoch, now) : undefined
  leaseRecheckFile = leaseFile ? `${leaseFile}.recheck` : undefined
  hasElection = lease !== undefined
  leaseHeldNow = () => lease !== undefined && lease.refusal() === undefined
  configureCoordinatorTerm({
    epoch,
    assertLeader: (method) => {
      const fence = coordinatorTermFence()
      // A fenced fixed-term coordinator still asks hosts for their term (status.get): only that can clear it.
      if (fence && method !== 'status.get') {
        throw new RemoteRuntimeClientError(
          'coordinator_term_fenced',
          coordinatorTermFixMessage(fence)
        )
      }
      const refusal = lease?.refusal()
      if (refusal) {
        // The cache may be behind the file (startup, a stalled main thread): refuse this send, and let a fresh
        // read decide whether to fence. Nothing is sent on an expired or unread lease either way.
        lease?.reread()
        throw new RemoteRuntimeClientError(
          'coordinator_term_pending',
          `This coordinator can't confirm its lease right now (${refusal}); retry in a moment.`
        )
      }
    }
  })
  return settings
}
