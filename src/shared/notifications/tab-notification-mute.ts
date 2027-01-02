import { parseLegacyNumericPaneKey, parsePaneKey } from '../workspace-layout/stable-pane-id'

/** True when the user muted notifications for the tab owning this terminal pane key. */
export function isPaneKeyTabNotificationMuted(
  mutedByTabId: Readonly<Record<string, boolean>> | undefined,
  paneKey: string | undefined
): boolean {
  if (!paneKey || !mutedByTabId) {
    return false
  }
  const tabId = parsePaneKey(paneKey)?.tabId ?? parseLegacyNumericPaneKey(paneKey)?.tabId
  return tabId !== undefined && mutedByTabId[tabId] === true
}
