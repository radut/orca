import { browserSessionRegistry } from '../../sessions/profiles/browser-session-registry'
import { toBrowserAuthNoticeProfile, type BrowserAuthNoticeProfile } from './browser-auth-notice'

/** The auth-notice profile of a tab's session profile id, falling back to the default profile. */
export function resolveBrowserAuthNoticeProfile(
  rawProfileId: string | null | undefined
): BrowserAuthNoticeProfile {
  const profile =
    browserSessionRegistry.getProfile(rawProfileId ?? 'default') ??
    browserSessionRegistry.getDefaultProfile()
  return toBrowserAuthNoticeProfile(profile)
}
