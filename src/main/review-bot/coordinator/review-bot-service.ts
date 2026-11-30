// The review bot's brain on the coordinator: takes the hosts' reports, keeps the ledger, stops loops and
// asks the owner, hands findings to the review bot's chat, and pauses unattended reviews when asked to.
import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import type { OrchestrationDb } from '../../runtime/orchestration/db/orchestration-db'
import {
  listReviewWorkspaces,
  readReviewMeta,
  writeReviewMeta,
  type ReviewWorkspace
} from '../../runtime/orchestration/db/review-bot/review-ledger-store'
import { countReviewRunsSince } from '../../runtime/orchestration/db/review-bot/review-run-store'
import {
  inQuietHours,
  parseReviewBotSettings,
  type ReviewBotSettings
} from '../../../shared/review-bot/review-bot-settings'
import {
  needsOwnerAttention,
  reviewHeadline,
  reviewSummaryBody,
  workspaceLabel
} from '../../../shared/review-bot/review-bot-summary'
import { applyReviewReport } from './review-report-ledger'
import { startIntakeCursor, takeNewReports, type IntakeReport } from './review-report-intake'
import { mailReviewBot, noticeOwner, switchWorkspaceReview } from './review-bot-effects'
import { installSecondaryReviewTriggers } from './review-secondary-triggers'

const TICK_MS = 5_000
export const SETTINGS_KEY = 'settings'
const appliedKey = (worktreeId: string): string => `applied:${worktreeId}`

export function readReviewBotSettings(db: OrchestrationDb): ReviewBotSettings {
  return parseReviewBotSettings(readReviewMeta(db, SETTINGS_KEY))
}

async function actOnReport(runtime: OrcaRuntimeService, intake: IntakeReport): Promise<void> {
  const db = runtime.getOrchestrationDb()
  const settings = readReviewBotSettings(db)
  const outcome = applyReviewReport(db, { ...intake, settings })
  if (outcome.kind === 'duplicate') {
    return
  }
  const { report } = intake
  const { workspace, askOwner } = outcome
  // A host that reports is already reviewing with what it was given; no switch is owed for it.
  if (readReviewMeta(db, appliedKey(workspace.worktreeId)) === null) {
    writeReviewMeta(db, appliedKey(workspace.worktreeId), `on:${workspace.reviewers.join(',')}`)
  }
  const label = workspaceLabel(workspace.worktreeId)
  if (askOwner) {
    // The next host switch sync turns reviews off there, with this reason.
    noticeOwner(runtime, {
      id: `review-bot:ask:${workspace.worktreeId}`,
      title: `Review bot stopped in ${label}`,
      body: `${askOwner} Say what to do, or run: orca review-bot resume --worktree id:${workspace.worktreeId}`,
      worktreeId: workspace.worktreeId
    })
    if (settings.botName) {
      await mailReviewBot(runtime, settings.botName, {
        type: 'handoff',
        subject: `Ask the owner: reviews stopped in ${label}`,
        body: `${askOwner}\n\n${reviewSummaryBody(report, 0)}\n\nAsk my owner whether to go on (orca review-bot resume), start a fix worker, or leave it.`
      })
    }
    return
  }
  if (report.findingCount === 0 && outcome.fixed === 0) {
    return
  }
  if (needsOwnerAttention(report)) {
    noticeOwner(runtime, {
      id: `review-bot:findings:${workspace.worktreeId}`,
      title: `Review: ${label}`,
      body: reviewHeadline(report, outcome.fixed),
      worktreeId: workspace.worktreeId
    })
  }
  if (settings.botName) {
    const unsent = report.findings.some((finding) => !finding.sent)
    await mailReviewBot(runtime, settings.botName, {
      // Findings the worker did not get need a decision; the rest is news for the summary.
      type: unsent ? 'handoff' : 'status',
      subject: `Review: ${reviewHeadline(report, outcome.fixed)}`.slice(0, 200),
      body: reviewSummaryBody(report, outcome.fixed)
    })
  }
}

/** Why unattended reviews should not run now, or null. */
export function unattendedPause(
  db: OrchestrationDb,
  settings: ReviewBotSettings,
  now: Date
): string | null {
  if (inQuietHours(settings.quietHours, now)) {
    return 'quiet hours'
  }
  if (settings.dailyReviews !== null) {
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const since = midnight.toISOString().replace('T', ' ').slice(0, 19)
    if (countReviewRunsSince(db, since) >= settings.dailyReviews) {
      return 'the daily review cap is reached'
    }
  }
  return null
}

function desiredState(workspace: ReviewWorkspace, pause: string | null): string {
  if (!workspace.optedIn) {
    return 'off'
  }
  if (workspace.state === 'waiting_owner') {
    return `off:${workspace.waitingReason ?? 'waiting for the owner'}`
  }
  return pause ? `off:${pause}` : `on:${workspace.reviewers.join(',')}`
}

/** Brings every watched workspace's host switch in line with the ledger, quiet hours and the cap. */
export async function syncHostSwitches(runtime: OrcaRuntimeService, now: Date): Promise<void> {
  const db = runtime.getOrchestrationDb()
  const pause = unattendedPause(db, readReviewBotSettings(db), now)
  for (const workspace of listReviewWorkspaces(db)) {
    const want = desiredState(workspace, pause)
    const key = appliedKey(workspace.worktreeId)
    if (readReviewMeta(db, key) === want) {
      continue
    }
    try {
      await switchWorkspaceReview(
        runtime,
        workspace,
        want.startsWith('on:') ? workspace.reviewers : null,
        want.startsWith('off:') ? want.slice(4) : undefined
      )
      writeReviewMeta(db, key, want)
    } catch (error) {
      console.warn(
        '[review-bot] switching reviews on the owning host failed',
        workspace.worktreeId,
        error
      )
    }
  }
}

let ticking = false

async function tick(runtime: OrcaRuntimeService, pollDone: () => void): Promise<void> {
  if (ticking) {
    return
  }
  ticking = true
  try {
    const db = runtime.getOrchestrationDb()
    for (const taken of takeNewReports(db)) {
      if ('report' in taken) {
        await actOnReport(runtime, taken)
      } else {
        console.warn('[review-bot] a review report was refused', taken.messageId, taken.reason)
      }
    }
    pollDone()
    await syncHostSwitches(runtime, new Date())
  } finally {
    ticking = false
  }
}

/** Starts the coordinator side; returns its stop. */
export function startReviewBotService(runtime: OrcaRuntimeService): () => void {
  try {
    startIntakeCursor(runtime.getOrchestrationDb())
  } catch (error) {
    console.warn('[review-bot] the review ledger is not ready', error)
  }
  const secondary = installSecondaryReviewTriggers(runtime, () => {
    const db = runtime.getOrchestrationDb()
    return unattendedPause(db, readReviewBotSettings(db), new Date())
  })
  const timer = setInterval(() => {
    void tick(runtime, secondary.pollDone).catch((error: unknown) =>
      console.warn('[review-bot] tick failed', error)
    )
  }, TICK_MS)
  timer.unref?.()
  return () => {
    clearInterval(timer)
    secondary.stop()
  }
}
