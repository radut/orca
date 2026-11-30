import type { OrchestrationDb } from '../orchestration-db'
import { COORDINATOR_HOST_ID } from '../../../../../shared/orchestration/hosts/host-registry-contract'

const ACTIVE_LOCAL = `status IN ('pending', 'dispatched')`

function count(db: OrchestrationDb, sql: string, ...params: string[]): number {
  const row = db.db.prepare(sql).get(...params)
  return typeof row?.count === 'number' ? row.count : 0
}

/**
 * Work this coordinator runs on each host now: starts not yet answered, Dispatches a server owns
 * that have not settled, workers attached the older way, and command jobs still running. A
 * retained worker that finished is idle.
 */
export function countHostLoads(db: OrchestrationDb, environmentIds: readonly string[]) {
  const loads = new Map<string, number>()
  for (const environmentId of environmentIds) {
    const jobs = count(
      db,
      `SELECT COUNT(*) AS count FROM host_jobs
        WHERE environment_id = ? AND state IN ('starting', 'running')`,
      environmentId
    )
    if (environmentId === COORDINATOR_HOST_ID) {
      loads.set(
        environmentId,
        jobs +
          count(
            db,
            `SELECT COUNT(*) AS count FROM dispatch_contexts
              WHERE ${ACTIVE_LOCAL} AND id NOT IN (SELECT dispatch_id FROM federated_dispatches)`
          )
      )
      continue
    }
    loads.set(
      environmentId,
      jobs +
        count(
          db,
          `SELECT COUNT(*) AS count FROM remote_placements
          WHERE environment_id = ? AND state = 'reserved'`,
          environmentId
        ) +
        count(
          db,
          `SELECT COUNT(*) AS count FROM remote_dispatches
            WHERE environment_id = ? AND task_settled_here = 0
              AND (CASE WHEN worker_state IS NULL THEN status IN ('pending', 'dispatched')
                   ELSE worker_state NOT IN ('succeeded', 'failed', 'stopped', 'abandoned') END)`,
          environmentId
        ) +
        count(
          db,
          `SELECT COUNT(*) AS count FROM dispatch_contexts d
            JOIN federated_dispatches f ON f.dispatch_id = d.id
            WHERE f.environment_id = ? AND d.${ACTIVE_LOCAL}`,
          environmentId
        )
    )
  }
  return loads
}
