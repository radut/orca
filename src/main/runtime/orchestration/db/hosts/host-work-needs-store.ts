import type { OrchestrationDb } from '../orchestration-db'
import {
  COORDINATOR_HOST_ID,
  type WorkWeight
} from '../../../../../shared/orchestration/hosts/host-registry-contract'
import {
  DEFAULT_RESOURCE_POLICY,
  type HostResourcePolicy,
  type WorkNeeds
} from '../../../../../shared/orchestration/hosts/host-resources-contract'

/** What each placed start declared it needs (so running work counts by its needs, not as one), why
 *  placement chose its host, and the owner's per-host reserve and disk floor. */
export const HOST_WORK_NEEDS_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS host_work_needs (
  request_key      TEXT PRIMARY KEY,
  environment_id   TEXT NOT NULL,
  weight           TEXT NOT NULL,
  profile          TEXT NOT NULL,
  ram_mib          INTEGER NOT NULL,
  disk_mib         INTEGER NOT NULL,
  cpu              REAL NOT NULL,
  -- Set once the start answered; links the needs to the work it became.
  dispatch_id      TEXT,
  job_id           TEXT,
  -- The placement's reasons (JSON PlacementExplanation), shown by worker-show and host-list.
  explanation      TEXT,
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_host_work_needs_env ON host_work_needs(environment_id);
CREATE INDEX IF NOT EXISTS idx_host_work_needs_dispatch ON host_work_needs(dispatch_id);
CREATE TABLE IF NOT EXISTS host_resource_policy (
  environment_id   TEXT PRIMARY KEY,
  ram_reserve_mib  INTEGER,
  disk_floor_mib   INTEGER,
  updated_at       TEXT NOT NULL DEFAULT (datetime('now'))
);
`

const NEEDS_KEEP_DAYS = 30

export type RecordedNeeds = { environmentId: string; weight: WorkWeight; needs: WorkNeeds }

/** Records the needs of a placed start under its request key; a retry keeps the first record. */
export function recordWorkNeeds(
  db: OrchestrationDb,
  requestKey: string,
  recorded: RecordedNeeds,
  explanation: unknown
): void {
  // Synchronous statements with no await between them: nothing else writes in between.
  db.db
    .prepare(
      `DELETE FROM host_work_needs WHERE created_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', ?)`
    )
    .run(`-${NEEDS_KEEP_DAYS} days`)
  const { needs } = recorded
  db.db
    .prepare(
      `INSERT INTO host_work_needs
         (request_key, environment_id, weight, profile, ram_mib, disk_mib, cpu, explanation)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`
    )
    .run(
      requestKey,
      recorded.environmentId,
      recorded.weight,
      needs.profile,
      needs.ramMib,
      needs.diskMib,
      needs.cpu,
      explanation === undefined ? null : JSON.stringify(explanation)
    )
}

/** Links recorded needs to the Dispatch or job the start became. */
export function linkWorkNeeds(
  db: OrchestrationDb,
  requestKey: string,
  link: { dispatchId?: string; jobId?: string }
): void {
  db.db
    .prepare(
      `UPDATE host_work_needs SET dispatch_id = COALESCE(?, dispatch_id), job_id = COALESCE(?, job_id)
        WHERE request_key = ?`
    )
    .run(link.dispatchId ?? null, link.jobId ?? null, requestKey)
}

/** The placement explanation recorded for a Dispatch, if it was placed by selector. */
export function readDispatchPlacement(db: OrchestrationDb, dispatchId: string): unknown {
  const row = db.db
    .prepare(
      `SELECT explanation FROM host_work_needs WHERE dispatch_id = ?
        ORDER BY created_at DESC LIMIT 1`
    )
    .get(dispatchId)
  if (typeof row?.explanation !== 'string') {
    return null
  }
  try {
    return JSON.parse(row.explanation)
  } catch {
    return null
  }
}

// Recorded needs whose work still runs there: a reserved placement or a running job under the
// same request key, or a Dispatch that has not settled (the same states countHostLoads counts).
const ACTIVE_SERVER_NEEDS = `
SELECT n.request_key AS key, n.ram_mib AS ram, n.disk_mib AS disk, n.created_at AS at
  FROM host_work_needs n WHERE n.environment_id = ?1 AND (
    n.request_key IN (SELECT request_key FROM remote_placements
                       WHERE environment_id = ?1 AND state = 'reserved')
    OR n.request_key IN (SELECT request_key FROM host_jobs
                          WHERE environment_id = ?1 AND state IN ('starting', 'running'))
    OR n.dispatch_id IN (SELECT dispatch_id FROM remote_dispatches
                          WHERE environment_id = ?1 AND task_settled_here = 0
                            AND (CASE WHEN worker_state IS NULL THEN status IN ('pending', 'dispatched')
                                 ELSE worker_state NOT IN ('succeeded', 'failed', 'stopped', 'abandoned') END))
    OR n.request_key IN (SELECT p.request_key FROM remote_placements p
                          JOIN remote_dispatches d ON d.dispatch_id = p.dispatch_id
                          WHERE p.environment_id = ?1 AND d.task_settled_here = 0
                            AND (CASE WHEN d.worker_state IS NULL THEN d.status IN ('pending', 'dispatched')
                                 ELSE d.worker_state NOT IN ('succeeded', 'failed', 'stopped', 'abandoned') END)))`

const ACTIVE_LOCAL_NEEDS = `
SELECT n.request_key AS key, n.ram_mib AS ram, n.disk_mib AS disk, n.created_at AS at
  FROM host_work_needs n WHERE n.environment_id = ?1 AND (
    n.request_key IN (SELECT request_key FROM host_jobs
                       WHERE environment_id = ?1 AND state IN ('starting', 'running'))
    OR n.dispatch_id IN (SELECT id FROM dispatch_contexts WHERE status IN ('pending', 'dispatched')))`

/** One running piece of work's recorded needs, and when it was placed. */
export type ActiveNeeds = { key: string; ramMib: number; diskMib: number; placedAt: string }

export function listActiveNeeds(db: OrchestrationDb, environmentId: string): ActiveNeeds[] {
  const sql = environmentId === COORDINATOR_HOST_ID ? ACTIVE_LOCAL_NEEDS : ACTIVE_SERVER_NEEDS
  return db.db
    .prepare(sql)
    .all(environmentId)
    .flatMap((row) =>
      typeof row.key === 'string' && typeof row.ram === 'number' && typeof row.disk === 'number'
        ? [
            {
              key: row.key,
              ramMib: row.ram,
              diskMib: row.disk,
              placedAt: typeof row.at === 'string' ? row.at : ''
            }
          ]
        : []
    )
}

export function readResourcePolicy(db: OrchestrationDb, environmentId: string): HostResourcePolicy {
  const row = db.db
    .prepare(
      'SELECT ram_reserve_mib, disk_floor_mib FROM host_resource_policy WHERE environment_id = ?'
    )
    .get(environmentId)
  if (!row) {
    return DEFAULT_RESOURCE_POLICY
  }
  return {
    ramReserveMib: typeof row.ram_reserve_mib === 'number' ? row.ram_reserve_mib : null,
    diskFloorMib: typeof row.disk_floor_mib === 'number' ? row.disk_floor_mib : null
  }
}

export function writeResourcePolicy(
  db: OrchestrationDb,
  environmentId: string,
  policy: HostResourcePolicy
): void {
  db.db
    .prepare(
      `INSERT INTO host_resource_policy (environment_id, ram_reserve_mib, disk_floor_mib)
       VALUES (?, ?, ?) ON CONFLICT(environment_id) DO UPDATE SET
         ram_reserve_mib = excluded.ram_reserve_mib, disk_floor_mib = excluded.disk_floor_mib,
         updated_at = datetime('now')`
    )
    .run(environmentId, policy.ramReserveMib, policy.diskFloorMib)
}
