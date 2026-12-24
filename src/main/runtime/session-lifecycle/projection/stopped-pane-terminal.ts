import type { RuntimeMobileSessionTabsSnapshot } from '../../../../shared/remote-runtime/session-graph/runtime-session-contracts'

/** The tab snapshot with the pane's row no longer naming its stopped terminal, as the saved layout
 *  already does; null when nothing named it. */
export function withoutStoppedPaneTerminal(
  snapshot: RuntimeMobileSessionTabsSnapshot | undefined,
  pane: { tabId: string; leafId: string; ptyId: string }
): RuntimeMobileSessionTabsSnapshot | null {
  const { tabId, leafId, ptyId } = pane
  let changed = false
  const tabs = snapshot?.tabs.map((tab) => {
    if (tab.type !== 'terminal' || tab.parentTabId !== tabId) {
      return tab
    }
    const own = tab.leafId === leafId && tab.ptyId === ptyId
    const layout = tab.parentLayout
    const inLayout = layout?.ptyIdsByLeafId?.[leafId] === ptyId
    if (!own && !inLayout) {
      return tab
    }
    changed = true
    const { [leafId]: _stopped, ...ptyIdsByLeafId } = layout?.ptyIdsByLeafId ?? {}
    return {
      ...tab,
      ...(own ? { ptyId: null, incarnationId: null } : {}),
      ...(layout && inLayout ? { parentLayout: { ...layout, ptyIdsByLeafId } } : {})
    }
  })
  return snapshot && tabs && changed ? { ...snapshot, tabs } : null
}
