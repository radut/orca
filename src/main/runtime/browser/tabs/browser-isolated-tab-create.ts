import { BrowserError } from '../../../browser/browser-error'
import { isEphemeralBrowserProfileId } from '../../../browser/sessions/profiles/browser-ephemeral-profile-id'
import {
  createEphemeralBrowserProfile,
  retireEphemeralBrowserProfile
} from '../../../browser/sessions/profiles/browser-ephemeral-profiles'
import type { RuntimeBrowserCommandHost } from '../commands/browser-command-contracts'
import type { RuntimeBrowserTabCreation } from './browser-tab-creation'

type TabCreate = RuntimeBrowserTabCreation['browserTabCreate']

/** `browser.tabCreate`, where `isolatedSession` (Load here) gives the page a jar of its own. */
export type IsolatableBrowserTabCreate = (
  params: Parameters<TabCreate>[0] & { isolatedSession?: true },
  caller?: Parameters<TabCreate>[1]
) => ReturnType<TabCreate>

export function isolatableBrowserTabCreate(
  creation: Pick<RuntimeBrowserTabCreation, 'browserTabCreate'>,
  host: Pick<
    RuntimeBrowserCommandHost,
    'getOffscreenBrowserBackend' | 'getAvailableAuthoritativeWindowId'
  >
): IsolatableBrowserTabCreate {
  return async ({ isolatedSession, ...params }, caller) => {
    // No other page may take a Load here page's jar.
    if (isEphemeralBrowserProfileId(params.profileId)) {
      throw new BrowserError(
        'invalid_argument',
        `Browser profile ${params.profileId} was not found`
      )
    }
    if (!isolatedSession) {
      return creation.browserTabCreate(params, caller)
    }
    // Only a window-less host: a window would show the page, and its sign-in, to whoever sits there.
    if (!host.getOffscreenBrowserBackend() || host.getAvailableAuthoritativeWindowId() !== null) {
      throw new BrowserError(
        'browser_command_unavailable',
        "This host's browser can't keep a page to itself."
      )
    }
    const profile = await createEphemeralBrowserProfile()
    try {
      return await creation.browserTabCreate(
        { ...params, profileId: profile.id, placement: { kind: 'server' } },
        caller
      )
    } catch (error) {
      await retireEphemeralBrowserProfile(profile.id)
      throw error
    }
  }
}
