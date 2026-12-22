import { randomUUID } from 'node:crypto'
import { session } from 'electron'
import type { BrowserSessionProfile } from '../../../../shared/browser/workspaces/browser-workspace-types'
import { installBrowserSessionPartitionPolicies } from '../partition-policies/browser-session-partition-policies'
import { browserSessionRegistry } from './browser-session-registry'
import {
  EPHEMERAL_BROWSER_PROFILE_PREFIX,
  isEphemeralBrowserProfileId
} from './browser-ephemeral-profile-id'

/** A jar for one Load here page: in memory only (no `persist:`), so nothing reaches disk. */
export async function createEphemeralBrowserProfile(): Promise<BrowserSessionProfile> {
  const id = `${EPHEMERAL_BROWSER_PROFILE_PREFIX}${randomUUID()}`
  const profile: BrowserSessionProfile = {
    id,
    scope: 'isolated',
    partition: `orca-browser-${id}`,
    label: 'Load here',
    source: null
  }
  try {
    await installBrowserSessionPartitionPolicies(profile)
  } catch (error) {
    const retirement = await import('./browser-session-profile-retirement')
    await retirement.retireFailedBrowserSessionProfile(
      profile.partition,
      session.fromPartition(profile.partition)
    )
    throw error
  }
  browserSessionRegistry.profiles.set(id, profile)
  return profile
}

/** Drops a Load here page's jar and wipes what it held. */
export async function retireEphemeralBrowserProfile(profileId: string): Promise<void> {
  const profile = browserSessionRegistry.getProfile(profileId)
  if (!profile || !isEphemeralBrowserProfileId(profileId)) {
    return
  }
  browserSessionRegistry.profiles.delete(profileId)
  const retirement = await import('./browser-session-profile-retirement')
  await retirement.retireDeletedBrowserSessionProfile(profile)
}

/** A Load here page's jar goes with its last page. */
export function retireEphemeralBrowserProfileOnceUnused(
  profileId: string | null,
  pagesInProfile: (profileId: string) => readonly string[]
): void {
  if (
    profileId &&
    isEphemeralBrowserProfileId(profileId) &&
    pagesInProfile(profileId).length === 0
  ) {
    void retireEphemeralBrowserProfile(profileId).catch(() => {})
  }
}

/** True when `candidate` is a Load here page's own jar. */
export function isEphemeralBrowserSession(candidate: Electron.Session): boolean {
  return isEphemeralBrowserProfileId(browserSessionRegistry.profileIdForSession(candidate))
}
