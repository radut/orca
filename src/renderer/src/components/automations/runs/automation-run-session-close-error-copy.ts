import { translate } from '@/i18n/i18n'
import {
  AUTOMATION_RUN_FAILURE_COPY as EN,
  type AutomationRunFailureCode
} from '../../../../../shared/automations/history/automation-run-failure-copy'
import type { RunFailureCopy } from './automation-run-fleet-error-copy'

/** Sentences for runs whose session was busy, or closed by Orca before the agent reported a result. */
export const SESSION_CLOSE_RUN_FAILURE_COPY: RunFailureCopy<
  Extract<AutomationRunFailureCode, `session${string}`>
> = {
  sessionBusy: () => translate('automations.runFailures.sessionBusy', EN.sessionBusy),
  sessionClosedWaiting: () =>
    translate('automations.runFailures.sessionClosedWaiting', EN.sessionClosedWaiting),
  sessionClosedIdle: () =>
    translate('automations.runFailures.sessionClosedIdle', EN.sessionClosedIdle),
  sessionClosedBeforeResult: () =>
    translate('automations.runFailures.sessionClosedBeforeResult', EN.sessionClosedBeforeResult)
}
