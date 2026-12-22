import { isDeepStrictEqual } from 'node:util'
import {
  isFinalAutomationRunStatus,
  type AutomationRun
} from '../../../shared/automations/history/automation-run'
import type { PersistedState } from '../../../shared/orca-profiles/persisted-state-types'
import { touchAutomation } from './automation-run-occurrence-folding'

function withoutSession(run: AutomationRun): AutomationRun {
  return {
    ...run,
    session: undefined,
    terminalSessionId: null,
    terminalPaneKey: null,
    terminalPtyId: null
  }
}

/** A finished run's session timer moving on, or its closed terminal's references clearing, is not
 *  a run: the automation's last run time stays. */
export function isSessionOnlyRunUpdate(previous: AutomationRun, updated: AutomationRun): boolean {
  return (
    isFinalAutomationRunStatus(previous.status) &&
    isDeepStrictEqual(withoutSession(previous), withoutSession(updated))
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
