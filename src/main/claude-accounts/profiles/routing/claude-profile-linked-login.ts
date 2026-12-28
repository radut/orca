import { usesLinkedLogin } from '../../../agent-logins/agent-login-selection-route'
import { findSelectedClaudeAccount } from '../../selection/runtime-selection'
import type { ClaudeProfileRouter } from './claude-profile-router'

export { usesLinkedLogin }

/** The host's selected Claude account; none while a converted login links it in place. */
export function selectedHostClaudeAccountId(
  settings: Parameters<typeof findSelectedClaudeAccount>[0]
): string | null {
  return usesLinkedLogin('claude')
    ? null
    : (findSelectedClaudeAccount(settings, { runtime: 'host' })?.id ?? null)
}

/** The home host launches read: a converted login is linked into System default's folder. */
export function claudeLaunchHome(
  router: Pick<ClaudeProfileRouter, 'systemDefaultHome' | 'routedHome'>
): string | null {
  return usesLinkedLogin('claude') ? router.systemDefaultHome() : router.routedHome()
}
