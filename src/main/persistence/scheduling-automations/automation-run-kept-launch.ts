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

/** A result's session timer state replaces the saved one, but a closed session never reopens: a
 *  timer write read before its close can't undo it. */
export function keptSessionField(
  current: Pick<AutomationRun, 'session'>,
  result: Pick<AutomationDispatchResult, 'session'>
): Pick<AutomationRun, 'session'> {
  const reopens = current.session?.phase === 'closed' && result.session?.phase !== 'closed'
  return result.session && !reopens ? { session: result.session } : {}
}
