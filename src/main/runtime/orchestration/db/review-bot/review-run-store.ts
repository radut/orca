import type { OrchestrationDb } from '../orchestration-db'

export type ReviewRunRecord = {
  worktreeId: string
  runId: string | null
  trigger: string
  head: string
  tree: string | null
  base: string | null
  state: string
  findingCount: number
  fingerprints: readonly string[]
}

/** Dedupe key: the same workspace, head, compare base and reviewed tree is one review. */
export function reviewRunKey(
  run: Pick<ReviewRunRecord, 'worktreeId' | 'head' | 'base' | 'tree'> & { state?: string }
): string {
  // A skipped review (the turn after findings changed nothing) follows the review of the same tree.
  const skipped = run.state === 'skipped' ? ['skipped'] : []
  return [run.worktreeId, run.head, run.base ?? '', run.tree ?? '', ...skipped].join('|')
}

/** Records a review; false when the same review was already recorded. */
export function recordReviewRun(db: OrchestrationDb, run: ReviewRunRecord): boolean {
  const result = db.db
    .prepare(
      `INSERT OR IGNORE INTO review_bot_runs (run_key, worktree_id, run_id, trigger, head, tree, base,
         state, finding_count, fingerprints)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      reviewRunKey(run),
      run.worktreeId,
      run.runId,
      run.trigger,
      run.head,
      run.tree,
      run.base,
      run.state,
      run.findingCount,
      JSON.stringify(run.fingerprints)
    )
  return Number(result.changes) > 0
}

export function hasReviewRun(
  db: OrchestrationDb,
  run: Pick<ReviewRunRecord, 'worktreeId' | 'head' | 'base' | 'tree'>
): boolean {
  return (
    db.db
      .prepare('SELECT 1 AS hit FROM review_bot_runs WHERE run_key = ?')
      .get(reviewRunKey(run)) !== undefined
  )
}

/** Reviews recorded since local midnight `dayStartIso` (UTC text as SQLite stores it). */
export function countReviewRunsSince(db: OrchestrationDb, sinceUtc: string): number {
  const row = db.db
    .prepare(
      `SELECT COUNT(*) AS n FROM review_bot_runs WHERE received_at >= ? AND state != 'skipped'`
    )
    .get(sinceUtc)
  return typeof row?.n === 'number' ? row.n : 0
}

export type ReviewRunRow = {
  worktreeId: string
  runId: string | null
  trigger: string
  head: string
  state: string
  findingCount: number
  receivedAt: string
}

export function listReviewRuns(
  db: OrchestrationDb,
  worktreeId: string | null,
  limit: number
): ReviewRunRow[] {
  const rows = worktreeId
    ? db.db
        .prepare(
          'SELECT * FROM review_bot_runs WHERE worktree_id = ? ORDER BY received_at DESC LIMIT ?'
        )
        .all(worktreeId, limit)
    : db.db.prepare('SELECT * FROM review_bot_runs ORDER BY received_at DESC LIMIT ?').all(limit)
  return rows.flatMap((row) =>
    typeof row.worktree_id === 'string' &&
    typeof row.trigger === 'string' &&
    typeof row.head === 'string' &&
    typeof row.state === 'string' &&
    typeof row.finding_count === 'number' &&
    typeof row.received_at === 'string'
      ? [
          {
            worktreeId: row.worktree_id,
            runId: typeof row.run_id === 'string' ? row.run_id : null,
            trigger: row.trigger,
            head: row.head,
            state: row.state,
            findingCount: row.finding_count,
            receivedAt: row.received_at
          }
        ]
      : []
  )
}
