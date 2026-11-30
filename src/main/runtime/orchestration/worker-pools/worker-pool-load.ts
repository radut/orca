import type { OrchestrationDb } from '../db/orchestration-db'

/**
 * Work this Orca has on a paired server: placements not yet answered plus Dispatches whose
 * worker has not settled there. A retained worker that finished counts as idle.
 */
export function countActiveWorkOnServer(db: OrchestrationDb, environmentId: string): number {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: COUNT(*) returns one number.
  const reserved = db.db
    .prepare(
      `SELECT COUNT(*) AS count FROM remote_placements
        WHERE environment_id = ? AND state = 'reserved'`
    )
    .get(environmentId) as { count: number }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: COUNT(*) returns one number.
  const running = db.db
    .prepare(
      `SELECT COUNT(*) AS count FROM remote_dispatches
        WHERE environment_id = ?
          AND task_settled_here = 0
          AND (CASE WHEN worker_state IS NULL
                    THEN status IN ('pending', 'dispatched')
                    ELSE worker_state NOT IN ('succeeded', 'failed', 'stopped', 'abandoned') END)`
    )
    .get(environmentId) as { count: number }
  return reserved.count + running.count
}
