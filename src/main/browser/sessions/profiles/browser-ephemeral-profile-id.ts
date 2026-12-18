import { BrowserError } from '../../browser-error'
// A Load here page's own in-memory jar: never saved, listed or reused, and wiped when its page closes.
export const EPHEMERAL_BROWSER_PROFILE_PREFIX = 'handoff-'

export function isEphemeralBrowserProfileId(profileId: string | null | undefined): boolean {
  return typeof profileId === 'string' && profileId.startsWith(EPHEMERAL_BROWSER_PROFILE_PREFIX)
}

/** A Load here page keeps its own jar; moving it would leave that jar with no page to wipe it. */
export function assertPageProfileSwitchable(currentProfileId: string): void {
  if (isEphemeralBrowserProfileId(currentProfileId)) {
    throw new BrowserError('invalid_argument', 'This page keeps its own sign-in; open a new tab.')
  }
}
