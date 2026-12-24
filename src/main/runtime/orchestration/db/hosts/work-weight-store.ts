import type { OrchestrationDb } from '../orchestration-db'
import type { WeightRun } from '../../../../../shared/orchestration/hosts/heavy-work-placement'

/** What fleet runs of a kind of work cost: a running Dispatch's peaks so far, and per
 *  `<repo>|<kind>` (and `any|<kind>`) the duration and peaks of its last few finished runs. */
export const WORK_WEIGHT_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS work_weight_runs (
  dispatch_id     TEXT PRIMARY KEY,
  environment_id  TEXT NOT NULL,
  weight_key      TEXT NOT NULL,
  kind            TEXT NOT NULL,
  heavy           INTEGER NOT NULL,
  peak_ram_mib    INTEGER NOT NULL DEFAULT 0,
  peak_cpu        REAL NOT NULL DEFAULT 0,
  started_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS work_weight_history (
  weight_key      TEXT PRIMARY KEY,
  -- JSON array of WeightRun of the last finished runs, oldest first.
  runs            TEXT NOT NULL,
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
`

const RUNS_KEPT = 10

/** The history key: the project the work is for (any when unknown) and its kind. */
export function weightKey(projectKey: string | null, kind: string): string {
  return `${projectKey ?? 'any'}|${kind}`
}

export function recordWeightRun(
  db: OrchestrationDb,
  run: { dispatchId: string; environmentId: string; key: string; kind: string; heavy: boolean }
): void {
  db.db
    .prepare(
      `INSERT OR IGNORE INTO work_weight_runs (dispatch_id, environment_id, weight_key, kind, heavy)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(run.dispatchId, run.environmentId, run.key, run.kind, run.heavy ? 1 : 0)
}

/** Raises a running Dispatch's peaks to what its worktree's processes use now. */
export function noteWeightSample(
  db: OrchestrationDb,
  dispatchId: string,
  ramMib: number,
  cpu: number
): void {
  db.db
    .prepare(
      `UPDATE work_weight_runs SET peak_ram_mib = MAX(peak_ram_mib, ?), peak_cpu = MAX(peak_cpu, ?)
        WHERE dispatch_id = ?`
    )
    .run(Math.round(ramMib), cpu, dispatchId)
}

export function readWeightHistory(db: OrchestrationDb, key: string): WeightRun[] {
  const row = db.db.prepare('SELECT runs FROM work_weight_history WHERE weight_key = ?').get(key)
  if (typeof row?.runs !== 'string') {
    return []
  }
  try {
    const parsed: unknown = JSON.parse(row.runs)
    return Array.isArray(parsed)
      ? parsed.filter(
          (r): r is WeightRun =>
            typeof r?.minutes === 'number' &&
            typeof r?.peakRamMib === 'number' &&
            typeof r?.peakCpu === 'number'
        )
      : []
  } catch {
    return []
  }
}

// Its Dispatch on the server has ended (or this Orca settled it); its last state time ends the run.
const ENDED = `(d.task_settled_here != 0 OR CASE WHEN d.worker_state IS NULL
  THEN d.status NOT IN ('pending', 'dispatched')
  ELSE d.worker_state IN ('succeeded', 'failed', 'stopped', 'abandoned') END)`

/** Moves runs whose Dispatch ended into their key's history; a run with no record is dropped a
 *  day on, never counted. */
export function foldEndedWeightRuns(db: OrchestrationDb): number {
  const rows = db.db
    .prepare(
      `SELECT w.dispatch_id, w.weight_key, w.peak_ram_mib, w.peak_cpu, d.dispatch_id AS known,
              (julianday(d.updated_at) - julianday(w.started_at)) * 1440 AS minutes
         FROM work_weight_runs w LEFT JOIN remote_dispatches d ON d.dispatch_id = w.dispatch_id
        WHERE (d.dispatch_id IS NOT NULL AND ${ENDED})
           OR (d.dispatch_id IS NULL AND w.started_at < datetime('now', '-1 day'))`
    )
    .all()
  for (const row of rows) {
    if (typeof row.dispatch_id !== 'string') {
      continue
    }
    if (
      typeof row.known === 'string' &&
      typeof row.weight_key === 'string' &&
      typeof row.minutes === 'number' &&
      typeof row.peak_ram_mib === 'number' &&
      row.peak_ram_mib > 0
    ) {
      const run: WeightRun = {
        minutes: Math.max(0, Math.round(row.minutes)),
        peakRamMib: row.peak_ram_mib,
        peakCpu: typeof row.peak_cpu === 'number' ? row.peak_cpu : 0
      }
      // Kept for its repo and for the kind across repos (a start that names no repo reads that).
      const kind = row.weight_key.slice(row.weight_key.lastIndexOf('|') + 1)
      for (const key of new Set([row.weight_key, weightKey(null, kind)])) {
        const runs = [...readWeightHistory(db, key), run].slice(-RUNS_KEPT)
        db.db
          .prepare(
            `INSERT INTO work_weight_history (weight_key, runs) VALUES (?, ?)
             ON CONFLICT(weight_key) DO UPDATE SET runs = excluded.runs, updated_at = datetime('now')`
          )
          .run(key, JSON.stringify(runs))
      }
    }
    db.db.prepare('DELETE FROM work_weight_runs WHERE dispatch_id = ?').run(row.dispatch_id)
  }
  return rows.length
}

export function hasOpenWeightRuns(db: OrchestrationDb): boolean {
  return !!db.db.prepare('SELECT 1 FROM work_weight_runs LIMIT 1').get()
}

/** Heavy runs still going per host, and how many of them are full checks. */
export function heavyRunsByHost(
  db: OrchestrationDb
): Map<string, { heavyRuns: number; fullChecks: number }> {
  const rows = db.db
    .prepare(
      `SELECT w.environment_id, COUNT(*) AS heavy_runs,
              SUM(CASE WHEN w.kind = 'full-check' THEN 1 ELSE 0 END) AS full_checks
         FROM work_weight_runs w LEFT JOIN remote_dispatches d ON d.dispatch_id = w.dispatch_id
        WHERE w.heavy = 1 AND (d.dispatch_id IS NULL OR NOT ${ENDED})
        GROUP BY w.environment_id`
    )
    .all()
  return new Map(
    rows.flatMap((row) =>
      typeof row.environment_id === 'string'
        ? [
            [
              row.environment_id,
              {
                heavyRuns: Number(row.heavy_runs) || 0,
                fullChecks: Number(row.full_checks) || 0
              }
            ]
          ]
        : []
    )
  )
}
