import { usesLinkedLogin } from '../../../agent-logins/agent-login-selection-route'
import { getSelectedClaudeAccountIdForTarget } from '../../selection/runtime-selection'

export { usesLinkedLogin }

/** The host's selected Claude account; none while a converted login links it in place. */
export function selectedHostClaudeAccountId(
  settings: Parameters<typeof getSelectedClaudeAccountIdForTarget>[0]
): string | null {
  return usesLinkedLogin('claude')
    ? null
    : getSelectedClaudeAccountIdForTarget(settings, { runtime: 'host' })
}
