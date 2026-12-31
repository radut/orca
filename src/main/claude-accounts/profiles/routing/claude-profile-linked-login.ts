import { usesLinkedLogin } from '../../../agent-login-route/agent-login-selection-route'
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

/** The home host launches read: a converted login is linked into System default's folder, but a
 *  pinned launch runs its own account's folder even then. */
export function claudeLaunchHome(
  router: Pick<ClaudeProfileRouter, 'systemDefaultHome' | 'routedHome'>,
  pinnedAccountId?: string | null
): string | null {
  if (pinnedAccountId) {
    return router.routedHome('checked', pinnedAccountId)
  }
  return usesLinkedLogin('claude') ? router.systemDefaultHome() : router.routedHome()
}
