import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import {
  getRemoteDispatch,
  type RemoteDispatchRow
} from '../../runtime/orchestration/db/remote-owned/remote-dispatch-records'
import { getRemoteRunLink } from '../../runtime/orchestration/db/remote-owned/remote-run-links'
import { stopRemoteWorker } from '../../runtime/orchestration/federation/remote-owned/remote-owned-stop'
import { stillLost } from '../../runtime/rpc/methods/orchestration/worker/move/resume-candidates'
import type { ResolvedRunSessionClose } from '../../../shared/automations/history/automation-run-session'

/** How a fleet run ended, as its owner's run history records it. */
export type FleetRunOutcome =
  | { kind: 'completed'; report: string | null }
  | { kind: 'failed'; reason: string }
  | { kind: 'lost' }
  /** Its session closed on the run's idle or waiting timer, on the worker. */
  | { kind: 'closed'; reason: 'idle' | 'waiting'; report: string | null }

const POLL_MS = 15_000
/** A run whose row stops changing is read less often, up to this. */
const MAX_POLL_MS = 120_000

export type FleetWatchDeps = {
  runtime: Pick<OrcaRuntimeService, 'parts'> & Parameters<typeof stopRemoteWorker>[0]
  now?: () => number
  after?: (run: () => void, ms: number) => { cancel: () => void }
  isLost?: (dispatchId: string) => boolean
  stop?: (record: RemoteDispatchRow) => Promise<void>
}

function sqliteTime(value: string | null): number | null {
  if (!value) {
    return null
  }
  const ms = Date.parse(`${value.replace(' ', 'T')}Z`)
  return Number.isFinite(ms) ? ms : null
}

function waitingSince(deps: FleetWatchDeps, dispatchId: string): boolean {
  const row = deps.runtime.parts.orchestration
    .getOrchestrationDb()
    .db.prepare(
      'SELECT 1 AS open FROM remote_owned_questions WHERE dispatch_id = ? AND ended IS NULL LIMIT 1'
    )
    .get(dispatchId)
  return row !== undefined
}

/** The outcome a settled or lost Dispatch already has; null while it still runs. */
export function fleetRunOutcomeOf(
  record: Pick<RemoteDispatchRow, 'status' | 'worker_state' | 'last_failure' | 'last_report'>,
  lost: boolean
): FleetRunOutcome | null {
  if (record.worker_state === 'succeeded') {
    return { kind: 'completed', report: record.last_report }
  }
  if (record.worker_state && ['failed', 'stopped', 'abandoned'].includes(record.worker_state)) {
    return { kind: 'failed', reason: record.last_failure ?? record.worker_state }
  }
  if (record.worker_state === null && !['pending', 'dispatched'].includes(record.status)) {
    return record.status === 'completed'
      ? { kind: 'completed', report: record.last_report }
      : { kind: 'failed', reason: record.last_failure ?? record.status }
  }
  return lost ? { kind: 'lost' } : null
}

/**
 * Follows a fleet run's Dispatch here, on its owner's computer, until it settles or its host is
 * lost. The run's idle and waiting timers close it on the worker as they would here: a worker
 * waiting on an answer nobody gives, or silent past the idle limit, is stopped there.
 */
export function watchFleetRun(
  deps: FleetWatchDeps,
  dispatchId: string,
  close: ResolvedRunSessionClose
): Promise<FleetRunOutcome> {
  const now = deps.now ?? Date.now
  const after =
    deps.after ??
    ((run, ms) => {
      const timer = setTimeout(run, ms)
      timer.unref?.()
      return { cancel: () => clearTimeout(timer) }
    })
  const isLost = deps.isLost ?? ((id) => stillLost(deps.runtime, id))
  const stop =
    deps.stop ??
    (async (record: RemoteDispatchRow) => {
      const link = getRemoteRunLink(
        deps.runtime.parts.orchestration.getOrchestrationDb(),
        record.conversation_id
      )
      if (link) {
        await stopRemoteWorker(deps.runtime, link, record.dispatch_id, undefined)
      }
    })
  let waitingFrom: number | null = null
  let closing: 'idle' | 'waiting' | null = null
  return new Promise((resolve) => {
    let timer: { cancel: () => void } | null = null
    let settled = false
    const settle = (outcome: FleetRunOutcome) => {
      settled = true
      timer?.cancel()
      resolve(outcome)
    }
    let delay = POLL_MS
    let seen = ''
    const check = () => {
      if (settled) {
        return
      }
      inspect()
      if (!settled) {
        timer = after(check, delay)
      }
    }
    const inspect = () => {
      const record = getRemoteDispatch(
        deps.runtime.parts.orchestration.getOrchestrationDb(),
        dispatchId
      )
      const state = record
        ? `${record.worker_state}|${record.status}|${record.progress_updated_at}|${record.updated_at}`
        : ''
      delay = state === seen ? Math.min(delay * 2, MAX_POLL_MS) : POLL_MS
      seen = state
      if (!record) {
        settle({ kind: 'failed', reason: 'Orca no longer has a record of this run.' })
        return
      }
      const outcome = fleetRunOutcomeOf(record, isLost(dispatchId))
      if (outcome) {
        settle(
          closing && outcome.kind !== 'lost'
            ? { kind: 'closed', reason: closing, report: record.last_report }
            : outcome
        )
        return
      }
      if (closing) {
        return
      }
      const at = now()
      waitingFrom = waitingSince(deps, dispatchId) ? (waitingFrom ?? at) : null
      const lastHeard = sqliteTime(record.progress_updated_at) ?? sqliteTime(record.updated_at)
      const reason =
        waitingFrom !== null && close.waitingMs !== null && at - waitingFrom >= close.waitingMs
          ? 'waiting'
          : waitingFrom === null &&
              close.idleMs !== null &&
              lastHeard !== null &&
              at - lastHeard >= close.idleMs
            ? 'idle'
            : null
      if (reason) {
        closing = reason
        stop(record).catch((error: unknown) => {
          console.warn('[automations] closing a fleet run on its worker failed', dispatchId, error)
          closing = null
        })
      }
    }
    check()
  })
}
