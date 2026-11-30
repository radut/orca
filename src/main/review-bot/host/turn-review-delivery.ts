// Where a turn review's findings go: to the working agent as mail (delivered when it rests, never into a
// running tool call) and home to the coordinator as a report its review bot reads.
import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import type { AiReviewHost } from '../../ai-review/ai-review-host'
import type { AiReviewRunStatus } from '../../../shared/ai-review/ai-review-types'
import { formatDiffComments } from '../../../shared/file-review/diff-comments-format'
import {
  REVIEW_FINDINGS_REPORT_KIND,
  REVIEW_FINDINGS_REPORT_VERSION,
  type ReviewFindingsReport
} from '../../../shared/review-bot/review-bot-report'
import { dispatchReportMailbox } from '../../runtime/orchestration/workers/reports/dispatch-report-mailbox'
import { reportedSlice, type TurnFinding } from './turn-review-findings'
import type { TurnReviewJob } from './turn-review-trigger'

export const REVIEW_BOT_SENDER = 'review-bot'

function agentMailBody(due: readonly TurnFinding[], held: number, commit: string): string {
  return [
    `An automatic review of your last turn found these (line numbers refer to the tree at ${commit.slice(0, 10)}; you may have changed it since). Fix the ones that are right; if one is wrong, say why in one line and move on.`,
    '',
    formatDiffComments(due.map((finding) => finding.note)),
    ...(held > 0
      ? [
          '',
          `${held} more finding${held === 1 ? '' : 's'} (lower severity or already sent) stay as notes in the diff.`
        ]
      : [])
  ].join('\n')
}

/** Mails the findings whose lines still exist to the worker; marks them sent. Returns how many went. */
export async function deliverTurnFindings(
  runtime: OrcaRuntimeService,
  host: AiReviewHost,
  job: TurnReviewJob,
  findings: readonly TurnFinding[]
): Promise<number> {
  const due = findings.filter((finding) => finding.send)
  const db = runtime.getOrchestrationDb()
  const dispatch = db.getDispatchContextById(job.snapshot.dispatchId)
  if (due.length === 0 || !dispatch) {
    return 0
  }
  const to = `dispatch:${dispatch.id}`
  db.insertMessage({
    from: REVIEW_BOT_SENDER,
    to,
    subject: `Review: ${due.length} finding${due.length === 1 ? '' : 's'} in your last turn`,
    body: agentMailBody(due, findings.length - due.length, job.snapshot.commit),
    type: 'status',
    runId: dispatch.run_id
  })
  runtime.notifyMessageArrived(to, 'status')
  const ids = new Set(due.map((finding) => finding.note.id))
  const base = host.readNotes(job.worktreeId) ?? []
  const now = Date.now()
  await host.writeNotes(
    `id:${job.worktreeId}`,
    base.map((note) => (ids.has(note.id) ? { ...note, sentAt: now } : note)),
    base
  )
  return due.length
}

/** Files the review in the worker's report mailbox; a coordinator elsewhere pulls it home with its mail. */
export function reportTurnReview(
  runtime: OrcaRuntimeService,
  job: TurnReviewJob,
  run: AiReviewRunStatus,
  outcome: {
    state: ReviewFindingsReport['state']
    findings: readonly TurnFinding[]
    delivered: number
  }
): void {
  const db = runtime.getOrchestrationDb()
  const dispatch = job.snapshot.dispatchId
    ? db.getDispatchContextById(job.snapshot.dispatchId)
    : undefined
  const { snapshot } = job
  const failed = run.reviewers.filter((reviewer) => reviewer.state === 'failed')
  const report: ReviewFindingsReport = {
    kind: REVIEW_FINDINGS_REPORT_KIND,
    v: REVIEW_FINDINGS_REPORT_VERSION,
    dispatchId: dispatch?.id ?? null,
    worktreeId: job.worktreeId,
    trigger: job.trigger,
    head: snapshot.head,
    commit: snapshot.commit,
    tree: snapshot.tree,
    base: snapshot.baseSha,
    runId: run.runId,
    state: failed.length === run.reviewers.length && failed.length > 0 ? 'failed' : outcome.state,
    ...(failed.length > 0
      ? {
          error: failed
            .map((r) => `${r.label}: ${r.error ?? 'failed'}`)
            .join('; ')
            .slice(0, 1000)
        }
      : {}),
    findingCount: outcome.findings.length,
    findings: reportedSlice(outcome.findings),
    delivered: outcome.delivered
  }
  // A review this coordinator asked for of its own idle workspace has no mailbox: it is handed back here.
  job.onReport?.(report)
  if (!dispatch) {
    return
  }
  const to = dispatchReportMailbox(db, dispatch)
  const count = outcome.findings.length
  db.insertMessage({
    from: REVIEW_BOT_SENDER,
    to,
    subject:
      outcome.state === 'skipped'
        ? 'Review: the turn after the findings changed nothing'
        : `Review: ${count} finding${count === 1 ? '' : 's'}, ${outcome.delivered} sent to the worker`,
    body: `Automatic review of ${snapshot.commit.slice(0, 12)} (tree ${snapshot.tree.slice(0, 12)}).`,
    type: 'status',
    payload: JSON.stringify(report),
    runId: dispatch.run_id,
    senderDispatchId: dispatch.id,
    orcaAuthored: 'review-report'
  })
  runtime.notifyMessageArrived(to, 'status')
}
