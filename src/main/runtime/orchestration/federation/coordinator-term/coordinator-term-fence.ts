import { writeFileDurable, durableWriteTempPath } from '../../../../filesystem/durable-file-write'
import {
  CoordinatorTermQuorum,
  type CoordinatorTermFenceState,
  type HostTermAnswer,
  type QuorumChange
} from './coordinator-term-quorum'

/** Optional: where a fixed-term coordinator reports whether it is fenced (its readiness probe reads it). */
export const ORCA_COORDINATOR_FENCE_FILE_ENV = 'ORCA_COORDINATOR_FENCE_FILE'
// While fenced, ask the hosts again this often: only their answers can clear the fence.
const REPROBE_MS = 60_000

type FenceListener = (state: CoordinatorTermFenceState | undefined) => void

const quorum = new CoordinatorTermQuorum()
const listeners = new Set<FenceListener>()
let settings: { epoch: number; fenceFile?: string; reprobe: () => Promise<unknown> } | undefined
let reprobeTimer: NodeJS.Timeout | undefined

/** Set up once by a coordinator with a fixed term (no election); elected replicas step down instead. */
export function configureCoordinatorTermFence(next: {
  epoch: number
  fenceFile?: string
  reprobe: () => Promise<unknown>
}): void {
  settings = next
  void writeFenceFile(undefined)
}

/** Set while a majority of term-aware hosts follow a newer coordinator term. */
export function coordinatorTermFence(): CoordinatorTermFenceState | undefined {
  return quorum.current()
}

export function coordinatorTermFixMessage(state: CoordinatorTermFenceState): string {
  return `Most hosts follow coordinator term ${state.higherTerm}, so this coordinator (term ${settings?.epoch ?? '?'}) is fenced: it sends nothing to hosts and its relay stops. Stop this copy, or set ORCA_COORDINATOR_EPOCH above ${state.higherTerm} if it is the one meant to lead.`
}

/** Relay, accounts and owner notices subscribe: fenced (state) or cleared (undefined). */
export function onCoordinatorTermFenced(listener: FenceListener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The hosts paired now (environment ids): the quorum's denominator. */
export function setCoordinatorTermFleet(hosts: readonly string[]): void {
  if (settings) {
    apply(quorum.setFleet(hosts))
  }
}

/** One host's answer; 'unreachable' keeps it in the denominator, 'unaware' (no terms in its Orca) removes it. */
export function recordHostTermAnswer(
  host: string,
  answer: HostTermAnswer | 'unreachable' | 'unaware'
): void {
  if (!settings) {
    return
  }
  apply(
    answer === 'unreachable'
      ? quorum.forget(host)
      : answer === 'unaware'
        ? quorum.markUnaware(host)
        : quorum.record(host, answer)
  )
}

function apply(change: QuorumChange): void {
  for (const host of change.recanted) {
    console.warn(
      `[orchestration] SECURITY: host ${host} reported a higher coordinator term earlier and now follows term ${settings?.epoch}; terms never go back, so one of its answers was false.`
    )
  }
  if (change.fence) {
    console.error(`[orchestration] ${coordinatorTermFixMessage(change.fence)}`)
    announceChange(change.fence)
    scheduleReprobe()
  } else if (change.cleared) {
    console.warn(
      `[orchestration] Coordinator term ${settings?.epoch} is no longer fenced: most hosts follow it again.`
    )
    clearTimeout(reprobeTimer)
    reprobeTimer = undefined
    announceChange(undefined)
  }
}

function announceChange(state: CoordinatorTermFenceState | undefined): void {
  void writeFenceFile(state)
  for (const listener of listeners) {
    try {
      listener(state)
    } catch (error) {
      console.error('[orchestration] A coordinator fence listener failed', error)
    }
  }
}

// Stops by itself once the fence clears.
function scheduleReprobe(): void {
  clearTimeout(reprobeTimer)
  reprobeTimer = setTimeout(() => {
    if (!quorum.current() || !settings) {
      return
    }
    settings
      .reprobe()
      .catch((error: unknown) =>
        console.error('[orchestration] Coordinator term re-probe failed', error)
      )
      .finally(() => {
        if (quorum.current()) {
          scheduleReprobe()
        }
      })
  }, REPROBE_MS)
  reprobeTimer.unref()
}

async function writeFenceFile(state: CoordinatorTermFenceState | undefined): Promise<void> {
  const file = settings?.fenceFile
  if (!file) {
    return
  }
  const body = state
    ? { fenced: true, epoch: settings?.epoch, ...state, fix: coordinatorTermFixMessage(state) }
    : { fenced: false, epoch: settings?.epoch }
  await writeFileDurable(durableWriteTempPath(file), file, `${JSON.stringify(body)}\n`).catch(
    (error: unknown) =>
      console.error('[orchestration] Could not write the coordinator fence file', error)
  )
}
