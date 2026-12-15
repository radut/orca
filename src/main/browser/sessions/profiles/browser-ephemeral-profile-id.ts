// A Load here page's own in-memory jar: never saved, listed or reused, and wiped when its page closes.
export const EPHEMERAL_BROWSER_PROFILE_PREFIX = 'handoff-'

export function isEphemeralBrowserProfileId(profileId: string | null | undefined): boolean {
  return typeof profileId === 'string' && profileId.startsWith(EPHEMERAL_BROWSER_PROFILE_PREFIX)
}
