// The coordinator's ledger step for one host report: dedupe, the hard loop guard, the optional fix-round
// cap, and what to tell the owner. Effects (host control, chat, phone) are the caller's.
import type { OrchestrationDb } from '../../runtime/orchestration/db/orchestration-db'
import {
  ensureReviewWorkspace,
  updateReviewWorkspace,
  type ReviewWorkspace
} from '../../runtime/orchestration/db/review-bot/review-ledger-store'
import { recordReviewRun } from '../../runtime/orchestration/db/review-bot/review-run-store'
import type { ReviewFindingsReport } from '../../../shared/review-bot/review-bot-report'
import { judgeFixRound, loopGuardReasonText } from '../../../shared/review-bot/review-loop-guard'
import type { ReviewBotSettings } from '../../../shared/review-bot/review-bot-settings'

export type ReportOutcome =
  | { kind: 'duplicate' }
  | {
      kind: 'recorded'
      workspace: ReviewWorkspace
      /** Stop unattended reviews there and ask the owner, with this reason. */
      askOwner: string | null
      /** Fingerprints the last fix round resolved. */
      fixed: number
      /** When the loop guard tripped: the fingerprints that stayed. */
      remaining: string[]
    }

export function applyReviewReport(
  db: OrchestrationDb,
  input: { report: ReviewFindingsReport; environmentId: string; settings: ReviewBotSettings }
): ReportOutcome {
  const { report, settings } = input
  const fingerprints = report.findings.map((finding) => finding.fingerprint)
  const fresh = recordReviewRun(db, {
    worktreeId: report.worktreeId,
    runId: report.runId,
    trigger: report.trigger,
    head: report.head,
    tree: report.tree,
    base: report.base,
    state: report.state,
    findingCount: report.findingCount,
    fingerprints
  })
  if (!fresh) {
    return { kind: 'duplicate' }
  }
  const before = ensureReviewWorkspace(db, {
    worktreeId: report.worktreeId,
    environmentId: input.environmentId,
    dispatchId: report.dispatchId
  })
  const base = {
    // A host only reviews turns of workspaces opted in there.
    optedIn: true,
    lastHead: report.head,
    lastTree: report.tree,
    lastBase: report.base,
    lastRunId: report.runId
  }
  if (before.state === 'waiting_owner') {
    return recorded(db, report.worktreeId, base, null, 0)
  }
  let fixed = 0
  // Findings the last round asked to fix that are still there: the host does not send them again,
  // so the next round carries them, and the guard can see them come back unchanged.
  let carried: string[] = []
  if (before.openRound && report.state !== 'failed') {
    const verdict = judgeFixRound(before.openRound, {
      tree: report.tree,
      head: report.head,
      fingerprints
    })
    if (verdict.trip) {
      const reason = loopGuardReasonText(verdict.reason, verdict.remaining.length)
      return recorded(
        db,
        report.worktreeId,
        { ...base, state: 'waiting_owner', waitingReason: reason, openRound: null },
        reason,
        0,
        verdict.remaining
      )
    }
    fixed = verdict.fixed.length
    carried = verdict.remaining
  }
  const sent = [
    ...new Set([
      ...carried,
      ...report.findings.filter((finding) => finding.sent).map((f) => f.fingerprint)
    ])
  ]
  if (sent.length === 0) {
    return recorded(db, report.worktreeId, { ...base, state: 'idle', openRound: null }, null, fixed)
  }
  const rounds = before.rounds + 1
  const cap = settings.autoFixRounds
  if (cap !== null && rounds > cap) {
    const reason = `${cap} fix round${cap === 1 ? '' : 's'} ran and findings remain; the cap is reached.`
    return recorded(
      db,
      report.worktreeId,
      { ...base, state: 'waiting_owner', waitingReason: reason, openRound: null, rounds },
      reason,
      fixed
    )
  }
  return recorded(
    db,
    report.worktreeId,
    {
      ...base,
      state: 'fixing',
      rounds,
      openRound: { addressed: sent, treeBefore: report.tree, headBefore: report.head }
    },
    null,
    fixed
  )
}

function recorded(
  db: OrchestrationDb,
  worktreeId: string,
  patch: Parameters<typeof updateReviewWorkspace>[2],
  askOwner: string | null,
  fixed: number,
  remaining: string[] = []
): ReportOutcome {
  const workspace = updateReviewWorkspace(db, worktreeId, patch)
  if (!workspace) {
    throw new Error(`The review ledger lost workspace ${worktreeId}.`)
  }
  return { kind: 'recorded', workspace, askOwner, fixed, remaining }
}

/** The owner answered: unattended reviews may run again, with a fresh round count. */
export function resumeReviewWorkspace(
  db: OrchestrationDb,
  worktreeId: string
): ReviewWorkspace | null {
  return updateReviewWorkspace(db, worktreeId, {
    state: 'idle',
    waitingReason: null,
    openRound: null,
    rounds: 0
  })
}
