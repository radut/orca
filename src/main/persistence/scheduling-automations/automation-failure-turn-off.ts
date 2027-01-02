import type { Automation } from '#shared/automations/automation-definition'
import type { PersistedState } from '#shared/orca-profiles/persisted-state-types'
import {
  automationFailureStreak,
  automationFailureStreakTurnsOff
} from '#shared/automations/history/automation-failure-streak'

/** Turns a recurring automation off once its stored runs end in enough failures in a row over
 *  long enough. Reads and writes in one synchronous step, so an edit is either already in or comes after. */
export function turnOffAutomationAfterFailedRuns(
  state: PersistedState,
  flush: () => void,
  id: string,
  now = Date.now()
): Automation | null {
  const current = (state.automations ?? []).find((entry) => entry.id === id)
  if (!current?.enabled || current.once) {
    return null
  }
  const runs = (state.automationRuns ?? []).filter((run) => run.automationId === id)
  const streak = automationFailureStreak(runs, current.failureStreakSince)
  if (!automationFailureStreakTurnsOff(streak)) {
    return null
  }
  const { failed, lastError } = streak
  const updated: Automation = {
    ...current,
    enabled: false,
    turnedOff: { failedRuns: failed, at: now, lastError },
    updatedAt: now
  }
  // Replace the array to invalidate identity-keyed list projections.
  state.automations = state.automations.map((entry) => (entry.id === id ? updated : entry))
  flush()
  return updated
}
