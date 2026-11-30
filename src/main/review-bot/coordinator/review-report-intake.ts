// Reads the hosts' review reports out of this coordinator's mail (local workers file them here; a paired
// host's come home with its workers' mail) and checks each one against who owns the workspace.
import type { OrchestrationDb } from '../../runtime/orchestration/db/orchestration-db'
import {
  parseReviewFindingsReport,
  REVIEW_FINDINGS_REPORT_KIND,
  type ReviewFindingsReport
} from '../../../shared/review-bot/review-bot-report'
import {
  getReviewWorkspace,
  readReviewMeta,
  writeReviewMeta
} from '../../runtime/orchestration/db/review-bot/review-ledger-store'
import { COORDINATOR_HOST_ID } from '../../../shared/orchestration/hosts/host-registry-contract'

const CURSOR_KEY = 'intake_sequence'
const BATCH = 100

export type IntakeReport = {
  messageId: string
  report: ReviewFindingsReport
  environmentId: string
}
export type IntakeRefusal = { messageId: string; reason: string }

type Row = {
  sequence: number
  id: string
  runId: string
  payload: string | null
  senderDispatch: string | null
}

/** Report mail of Runs this Orca coordinates, after the cursor; a paired host's own peer Runs are not ours. */
function readAfter(db: OrchestrationDb, after: number): Row[] {
  return db.db
    .prepare(
      `SELECT m.sequence, m.id, m.run_id, m.payload, p.dispatch_id AS sender_dispatch
         FROM messages m
         LEFT JOIN message_dispatch_provenance p ON p.message_id = m.id
        WHERE m.sequence > ? AND m.type = 'status' AND m.payload LIKE ?
          AND m.run_id NOT IN (SELECT run_id FROM peer_runs)
        ORDER BY m.sequence LIMIT ?`
    )
    .all(after, `%"kind":"${REVIEW_FINDINGS_REPORT_KIND}"%`, BATCH)
    .flatMap((row) =>
      typeof row.sequence === 'number' &&
      typeof row.id === 'string' &&
      typeof row.run_id === 'string'
        ? [
            {
              sequence: row.sequence,
              id: row.id,
              runId: row.run_id,
              payload: typeof row.payload === 'string' ? row.payload : null,
              senderDispatch: typeof row.sender_dispatch === 'string' ? row.sender_dispatch : null
            }
          ]
        : []
    )
}

/** The host and worktree that own a Dispatch's work, as this coordinator recorded them. */
function dispatchOwner(
  db: OrchestrationDb,
  dispatchId: string
): { environmentId: string; worktreeId: string | null } | null {
  const remote = db.db
    .prepare('SELECT environment_id, worktree_id FROM remote_dispatches WHERE dispatch_id = ?')
    .get(dispatchId)
  if (typeof remote?.environment_id === 'string') {
    return {
      environmentId: remote.environment_id,
      worktreeId: typeof remote.worktree_id === 'string' ? remote.worktree_id : null
    }
  }
  const local = db.getWorkerDispatch(dispatchId)
  return local
    ? { environmentId: COORDINATOR_HOST_ID, worktreeId: local.worktree_id ?? null }
    : null
}

/** Mail of a Run this Orca coordinates on a host comes home under that host's link. */
function cameFrom(db: OrchestrationDb, runId: string, environmentId: string): boolean {
  return (
    db.db
      .prepare('SELECT 1 AS hit FROM remote_run_links WHERE run_id = ? AND environment_id = ?')
      .get(runId, environmentId) !== undefined
  )
}

/** A report counts only from the worker it names, about the worktree that worker owns. */
export function admitReport(
  db: OrchestrationDb,
  row: Pick<Row, 'id' | 'runId' | 'payload' | 'senderDispatch'>
): IntakeReport | IntakeRefusal {
  const report = parseReviewFindingsReport(row.payload)
  if (!report) {
    return { messageId: row.id, reason: 'not a readable review report' }
  }
  if (!report.dispatchId || report.dispatchId !== row.senderDispatch) {
    return { messageId: row.id, reason: 'the report names a worker other than its sender' }
  }
  const owner = dispatchOwner(db, report.dispatchId)
  if (!owner) {
    return { messageId: row.id, reason: `no worker ${report.dispatchId} on this coordinator` }
  }
  if (owner.worktreeId !== report.worktreeId) {
    return { messageId: row.id, reason: 'the report names a workspace its worker does not own' }
  }
  if (
    owner.environmentId !== COORDINATOR_HOST_ID &&
    !cameFrom(db, row.runId, owner.environmentId)
  ) {
    return {
      messageId: row.id,
      reason: 'the report did not come in from the host that owns the worker'
    }
  }
  const known = getReviewWorkspace(db, report.worktreeId)
  if (known && known.environmentId !== owner.environmentId) {
    return { messageId: row.id, reason: 'the workspace belongs to another host' }
  }
  return { messageId: row.id, report, environmentId: owner.environmentId }
}

/** Admits every report after the cursor and moves the cursor past them. */
export function takeNewReports(db: OrchestrationDb): (IntakeReport | IntakeRefusal)[] {
  const after = Number(readReviewMeta(db, CURSOR_KEY) ?? '0')
  const rows = readAfter(db, Number.isFinite(after) ? after : 0)
  if (rows.length === 0) {
    return []
  }
  writeReviewMeta(db, CURSOR_KEY, String(rows.at(-1)?.sequence ?? after))
  return rows.map((row) => admitReport(db, row))
}

/** A fresh coordinator starts its cursor at the newest mail, so old reports are not replayed. */
export function startIntakeCursor(db: OrchestrationDb): void {
  if (readReviewMeta(db, CURSOR_KEY) !== null) {
    return
  }
  const row = db.db.prepare('SELECT MAX(sequence) AS top FROM messages').get()
  writeReviewMeta(db, CURSOR_KEY, String(typeof row?.top === 'number' ? row.top : 0))
}
