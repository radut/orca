import type { OrchestrationDb } from '../../db/orchestration-db'
import { usageLimitAccountFacts } from '../../worker-accounts/worker-account-report-facts'
import type { WorkerTurnStop } from './worker-turn-stop-report'

/** A stop report's payload: the request error's facts, else the stop reason, plus a usage-limited
 *  worker's account and the approval it stopped on. */
export function workerTurnStopPayload(
  db: OrchestrationDb,
  dispatchId: string,
  stop: Pick<WorkerTurnStop, 'from' | 'reason' | 'requestError' | 'approval' | 'closedBy'>
): Record<string, unknown> {
  return {
    dispatchId,
    handle: stop.from,
    ...(stop.requestError ? stop.requestError.facts : { stopReason: stop.reason }),
    ...usageLimitAccountFacts(db, dispatchId, stop.requestError?.kind),
    ...(stop.closedBy ? { closedBy: stop.closedBy } : {}),
    ...(stop.approval ? { approval: stop.approval } : {})
  }
}
