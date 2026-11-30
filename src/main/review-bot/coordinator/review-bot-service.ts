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
import { startIntakeCursor, takeNewReports } from './review-report-intake'
import { switchWorkspaceReview } from './review-bot-effects'
import { actOnReport, appliedKey, digestOnDone, SETTINGS_KEY } from './review-report-actions'
import { installSecondaryReviewTriggers } from './review-secondary-triggers'

const TICK_MS = 5_000
const IDLE_TICK_MAX_MS = 120_000

export function readReviewBotSettings(db: OrchestrationDb): ReviewBotSettings {
  return parseReviewBotSettings(readReviewMeta(db, SETTINGS_KEY))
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

/** One pass; true when it found reports to act on. */
async function tick(runtime: OrcaRuntimeService, pollDone: () => void): Promise<boolean> {
  if (ticking) {
    return true
  }
  ticking = true
  try {
    const db = runtime.getOrchestrationDb()
    const reports = takeNewReports(db)
    for (const taken of reports) {
      if ('report' in taken) {
        // One report's failure must not lose the rest of the batch.
        await actOnReport(runtime, taken).catch((error: unknown) =>
          console.warn('[review-bot] acting on a review report failed', taken.messageId, error)
        )
      } else {
        console.warn('[review-bot] a review report was refused', taken.messageId, taken.reason)
      }
    }
    pollDone()
    await syncHostSwitches(runtime, new Date())
    return reports.length > 0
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
  const secondary = installSecondaryReviewTriggers(runtime, {
    paused: () => {
      const db = runtime.getOrchestrationDb()
      return unattendedPause(db, readReviewBotSettings(db), new Date())
    },
    onDone: (workspace) =>
      void digestOnDone(runtime, workspace).catch((error: unknown) =>
        console.warn('[review-bot] the done digest failed', workspace.worktreeId, error)
      )
  })
  // Reports come in bursts around agent turns: look again soon after one, back off while idle
  // (the slowest pace still turns quiet hours on and off within a couple of minutes).
  let delay = TICK_MS
  let timer: ReturnType<typeof setTimeout> | null = null
  let stopped = false
  const schedule = (): void => {
    timer = setTimeout(() => {
      void tick(runtime, secondary.pollDone)
        .catch((error: unknown) => {
          console.warn('[review-bot] tick failed', error)
          return false
        })
        .then((busy) => {
          delay = busy ? TICK_MS : Math.min(delay * 2, IDLE_TICK_MAX_MS)
          if (!stopped) {
            schedule()
          }
        })
    }, delay)
    timer.unref?.()
  }
  schedule()
  return () => {
    stopped = true
    if (timer) {
      clearTimeout(timer)
    }
    secondary.stop()
  }
}
