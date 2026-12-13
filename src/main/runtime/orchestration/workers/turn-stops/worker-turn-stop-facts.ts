import type { OrchestrationDb } from '../../db/orchestration-db'
import { usageLimitAccountFacts } from '../../worker-accounts/worker-account-report-facts'
import type { WorkerTurnStop } from './worker-turn-stop-report'

/** A stop report's facts: the request error's, else the stop reason, plus a usage-limited worker's account. */
export function workerTurnStopFacts(
  db: OrchestrationDb,
  dispatchId: string,
  stop: Pick<WorkerTurnStop, 'reason' | 'requestError'>
): Record<string, unknown> {
  return {
    ...(stop.requestError ? stop.requestError.facts : { stopReason: stop.reason }),
    ...usageLimitAccountFacts(db, dispatchId, stop.requestError?.kind)
  }
}
