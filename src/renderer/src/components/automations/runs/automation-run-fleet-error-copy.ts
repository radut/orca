import { translate } from '@/i18n/i18n'
import {
  AUTOMATION_RUN_FAILURE_COPY as EN,
  type AutomationRunFailureCode
} from '../../../../../shared/automations/history/automation-run-failure-copy'
import type { AutomationRun } from '../../../../../shared/automations/history/automation-run'

type FleetRunFailureCode = Extract<AutomationRunFailureCode, `fleet${string}`>

/** Sentences for runs the fleet could not place or lost a worker under. */
export const FLEET_RUN_FAILURE_COPY: Record<
  FleetRunFailureCode,
  (params: AutomationRun['errorParams']) => string | null
> = {
  fleetNeedsProject: () =>
    translate('automations.runFailures.fleetNeedsProject', EN.fleetNeedsProject),
  fleetNotPlaced: (params) => {
    const reason = params?.reason
    return typeof reason === 'string'
      ? translate('automations.runFailures.fleetNotPlaced', EN.fleetNotPlaced, { reason })
      : null
  },
  fleetWorkerLost: (params) => {
    const host = params?.host
    return typeof host === 'string'
      ? translate('automations.runFailures.fleetWorkerLost', EN.fleetWorkerLost, { host })
      : null
  },
  fleetWorkerFailed: (params) => {
    const host = params?.host
    const reason = params?.reason
    return typeof host === 'string' && typeof reason === 'string'
      ? translate('automations.runFailures.fleetWorkerFailed', EN.fleetWorkerFailed, {
          host,
          reason
        })
      : null
  }
}
