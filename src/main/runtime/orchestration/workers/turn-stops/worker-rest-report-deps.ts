import type { OrchestrationDb } from '../../db/orchestration-db'
import { archiveTurnAtFence } from '../session-archive/worker-turn-archiving'
import { backgroundWaitReportDeps } from './worker-background-wait-rows'
import type { WorkerTurnStopReportDeps } from './worker-turn-stop-report'

/** What a worker's rest reports need beyond the runtime's own: background waits, and the turn archive. */
export function workerRestReportDeps(
  getDb: () => OrchestrationDb | null
): Pick<
  WorkerTurnStopReportDeps,
  'chatWaitsOnBackground' | 'backgroundStopRequestedSince' | 'onTurnFence'
> {
  return {
    ...backgroundWaitReportDeps(),
    onTurnFence: (dispatchId) => void archiveTurnAtFence(getDb, dispatchId)
  }
}
