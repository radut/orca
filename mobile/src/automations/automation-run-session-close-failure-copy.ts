import {
  AUTOMATION_RUN_FAILURE_COPY as EN,
  type AutomationRunFailureCode
} from '../../../src/shared/automations/history/automation-run-failure-copy'
import type { Translate } from '../i18n/mobile-i18n'
import type { MobileAutomationRun } from './automation-reply-schema'

/** Sentences for runs whose session was busy, or closed by Orca before the agent reported a result. */
export const SESSION_CLOSE_RUN_FAILURE_COPY: Record<
  Extract<AutomationRunFailureCode, `session${string}`>,
  (params: MobileAutomationRun['errorParams'], t: Translate) => string | null
> = {
  sessionBusy: (_params, t) => t('automations.runFailures.sessionBusy', EN.sessionBusy),
  sessionClosedWaiting: (_params, t) =>
    t('automations.runFailures.sessionClosedWaiting', EN.sessionClosedWaiting),
  sessionClosedIdle: (_params, t) =>
    t('automations.runFailures.sessionClosedIdle', EN.sessionClosedIdle),
  sessionClosedBeforeResult: (_params, t) =>
    t('automations.runFailures.sessionClosedBeforeResult', EN.sessionClosedBeforeResult)
}
