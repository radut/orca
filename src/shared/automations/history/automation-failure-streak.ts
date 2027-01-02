import {
  AUTOMATION_RUN_CANCELLED_ERROR,
  isFinalAutomationRunStatus,
  type AutomationRun
} from './automation-run'
import type { AutomationRunFailureCode } from './automation-run-failure-copy'

/** Failed recurring runs in a row that turn an automation off. */
const AUTOMATION_FAILURES_TO_TURN_OFF = 5

/** The least time between a streak's oldest and newest failure that turns an automation off, so a
 *  short outage never stops a frequent schedule. */
const AUTOMATION_FAILURE_STREAK_MIN_SPAN_MS = 60 * 60 * 1000

type StreakRun = Pick<
  AutomationRun,
  | 'status'
  | 'trigger'
  | 'error'
  | 'errorCode'
  | 'usageLimited'
  | 'retryableStartFailure'
  | 'createdAt'
>

/** Failures that say nothing about the automation: its host was away, Orca restarted, the user
 *  stopped it, or it waited on something busy. */
const NEUTRAL_FAILURE_CODES: ReadonlySet<string> = new Set<AutomationRunFailureCode>([
  'noDispatchHost',
  'agentDidNotStartSlept',
  'wslDistroStopped',
  'missedGraceWindow',
  'wslMoveInProgress',
  'chatMoveInProgress',
  'agentResultNotRecorded',
  'agentUnconfirmedAfterRestart',
  'agentInterrupted',
  'agentInterruptedOpenChat',
  'botsOff',
  'botsOffByTeam',
  'botPaused',
  'runCancelled',
  'earlierRunQueued',
  'sessionBusy',
  'gitIndexLocked'
])

/** How one run bears on the streak: a success resets it, an unfinished run hides what comes
 *  before it, and skips, manual runs and failures above count neither way. */
export function automationRunStreakEffect(
  run: StreakRun
): 'success' | 'failure' | 'neutral' | 'unfinished' {
  if (!isFinalAutomationRunStatus(run.status)) {
    return 'unfinished'
  }
  if (run.status === 'completed') {
    return 'success'
  }
  if (
    run.status !== 'dispatch_failed' ||
    run.trigger === 'manual' ||
    run.usageLimited ||
    run.retryableStartFailure ||
    run.error === AUTOMATION_RUN_CANCELLED_ERROR ||
    (run.errorCode !== undefined && NEUTRAL_FAILURE_CODES.has(run.errorCode))
  ) {
    return 'neutral'
  }
  return 'failure'
}

type FailureStreak = { failed: number; lastError: string | null; spanMs: number }

/** Failed runs in a row, newest first, created after `since`: how many, the newest failure's
 *  error, and the time from the oldest failure to the newest. */
export function automationFailureStreak(runs: readonly StreakRun[], since = 0): FailureStreak {
  let failed = 0
  let lastError: string | null = null
  let newestAt = 0
  let oldestAt = 0
  // Ordered by creation, so runs that finish out of order still read in schedule order.
  for (const run of runs.toSorted((left, right) => right.createdAt - left.createdAt)) {
    if (run.createdAt <= since) {
      break
    }
    const effect = automationRunStreakEffect(run)
    if (effect === 'success' || effect === 'unfinished') {
      break
    }
    if (effect === 'failure') {
      if (failed === 0) {
        lastError = run.error
        newestAt = run.createdAt
      }
      oldestAt = run.createdAt
      failed += 1
    }
  }
  return { failed, lastError, spanMs: newestAt - oldestAt }
}

/** Whether a streak turns its automation off: enough failures, and over long enough. */
export function automationFailureStreakTurnsOff(streak: FailureStreak): boolean {
  return (
    streak.failed >= AUTOMATION_FAILURES_TO_TURN_OFF &&
    streak.spanMs >= AUTOMATION_FAILURE_STREAK_MIN_SPAN_MS
  )
}
