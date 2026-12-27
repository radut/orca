import type {
  AutomationDispatchResult,
  AutomationRun
} from '../../../shared/automations/history/automation-run'

/** Launch evidence later updates keep: the first dispatch-start time, and where the run went. */
export function keptLaunchFields(
  current: Pick<AutomationRun, 'launchedAt' | 'ranOn'>,
  result: Pick<AutomationDispatchResult, 'launchedAt' | 'ranOn'>
): Pick<AutomationRun, 'launchedAt' | 'ranOn'> {
  const launchedAt = current.launchedAt ?? result.launchedAt
  // A re-placement after a lost worker replaces where it ran.
  const ranOn = result.ranOn ?? current.ranOn
  return { ...(launchedAt !== undefined ? { launchedAt } : {}), ...(ranOn ? { ranOn } : {}) }
}
