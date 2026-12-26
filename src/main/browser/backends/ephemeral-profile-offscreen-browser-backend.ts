import { retireEphemeralBrowserProfileOnceUnused } from '../sessions/profiles/browser-ephemeral-profiles'
import { OffscreenBrowserBackend } from './offscreen-browser-backend'

/** Offscreen pages whose Load here jar goes with the last page that used it. */
export class EphemeralProfileOffscreenBrowserBackend extends OffscreenBrowserBackend {
  override async closeTab(browserPageId: string): Promise<void> {
    // Read before closing: the page's profile is forgotten with it.
    const profileId = this.browserManager.getSessionProfileIdForTab(browserPageId)
    await super.closeTab(browserPageId)
    retireEphemeralBrowserProfileOnceUnused(profileId, (id) => this.pageIdsInProfile(id))
  }
}
