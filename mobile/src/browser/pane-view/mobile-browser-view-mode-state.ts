import type { MobileBrowserViewMode } from '../screencast/browser-screencast-request-parameters'

const BROWSER_VIEW_MODE_STATE_LIMIT = 40
const browserViewModeByPageKey = new Map<string, MobileBrowserViewMode>()
// Pages this phone opened; kept apart so they never evict a page's explicit choice.
const phoneOpenedPageKeys = new Set<string>()

// The choice lives on the phone: a page opened on the desktop still opens here in mobile view, and the desktop keeps its own.
export function getInitialMobileBrowserViewMode(
  worktreeId: string,
  browserPageId: string | null
): MobileBrowserViewMode {
  const pageKey = makeBrowserViewModePageKey(worktreeId, browserPageId)
  // Every page starts at phone width here, phone-opened or not, unless this phone chose otherwise.
  return (pageKey && browserViewModeByPageKey.get(pageKey)) || 'mobile'
}

/** A page the phone opened is read on the phone, so it starts at phone width. */
export function markPhoneOpenedBrowserPage(worktreeId: string, browserPageId: string): void {
  const pageKey = makeBrowserViewModePageKey(worktreeId, browserPageId)
  if (!pageKey) {
    return
  }
  phoneOpenedPageKeys.delete(pageKey)
  phoneOpenedPageKeys.add(pageKey)
  trimOldestKeys(phoneOpenedPageKeys)
}

export function unmarkPhoneOpenedBrowserPage(worktreeId: string, browserPageId: string): void {
  const pageKey = makeBrowserViewModePageKey(worktreeId, browserPageId)
  if (!pageKey) {
    return
  }
  phoneOpenedPageKeys.delete(pageKey)
}

export function saveMobileBrowserViewMode(
  worktreeId: string,
  browserPageId: string | null,
  viewMode: MobileBrowserViewMode
): void {
  const pageKey = makeBrowserViewModePageKey(worktreeId, browserPageId)
  if (!pageKey) {
    return
  }
  browserViewModeByPageKey.delete(pageKey)
  browserViewModeByPageKey.set(pageKey, viewMode)
  trimOldestKeys(browserViewModeByPageKey)
}

function trimOldestKeys(keys: Map<string, unknown> | Set<string>): void {
  while (keys.size > BROWSER_VIEW_MODE_STATE_LIMIT) {
    const oldestKey = keys.keys().next().value
    if (typeof oldestKey !== 'string') {
      break
    }
    keys.delete(oldestKey)
  }
}

export function clearMobileBrowserViewModeState(): void {
  browserViewModeByPageKey.clear()
  phoneOpenedPageKeys.clear()
}

function makeBrowserViewModePageKey(
  worktreeId: string,
  browserPageId: string | null
): string | null {
  return browserPageId ? `${worktreeId}:${browserPageId}` : null
}
