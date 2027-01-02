import { isDeepStrictEqual } from 'node:util'
import type { AutomationRun } from '../../../shared/automations/history/automation-run'
import type { PersistedState } from '../../../shared/orca-profiles/persisted-state-types'
import { touchAutomation } from './automation-run-occurrence-folding'

function withoutRetention(run: AutomationRun): AutomationRun {
  return {
    ...run,
    session: undefined,
    terminalSessionId: null,
    terminalPaneKey: null,
    terminalPtyId: null,
    outputSnapshot: null
  }
}

/** A run's session timer moving on, its closing screen saved, or its terminal's references clearing
 *  is not a run: the automation's last run time stays. */
export function isSessionOnlyRunUpdate(previous: AutomationRun, updated: AutomationRun): boolean {
  return (
    previous.status === updated.status &&
    isDeepStrictEqual(withoutRetention(previous), withoutRetention(updated))
  )
}

/** Stamps the automation's last run unless only the session moved; true when it was stamped. */
export function touchUnlessSessionOnly(
  state: PersistedState,
  previous: AutomationRun,
  updated: AutomationRun,
  now: number
): boolean {
  return (
    !isSessionOnlyRunUpdate(previous, updated) && touchAutomation(state, updated.automationId, now)
  )
}

/** Flushes a run update; only a real run update stamps the automation's last run. */
export function flushRunUpdate(
  operations: {
    state: PersistedState
    flush: (options?: { touchedAutomations?: boolean }) => void
  },
  previous: AutomationRun,
  updated: AutomationRun,
  now: number
): void {
  const touchedAutomations = touchUnlessSessionOnly(operations.state, previous, updated, now)
  operations.flush({ touchedAutomations })
}
