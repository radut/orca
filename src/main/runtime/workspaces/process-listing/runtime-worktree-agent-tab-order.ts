import type { RuntimeMobileSessionTabsSnapshot } from '../../../../shared/remote-runtime/session-graph/runtime-session-contracts'
import { rankTabsByStrip } from '../../../../shared/workspace-layout/tab-groups/tab-strip-rank'

/** A workspace's tab ranks from its published session snapshot, so phone rows follow the tab strip. */
export function rankSnapshotTabs(
  snapshot:
    | Pick<RuntimeMobileSessionTabsSnapshot, 'tabGroups' | 'tabGroupLayout' | 'tabs'>
    | undefined
): Map<string, number> {
  if (!snapshot?.tabGroups?.length) {
    return new Map()
  }
  // A terminal row names its desktop tab; the snapshot also lists each pane under its own id.
  const aliases = new Map<string, string[]>()
  const link = (from: string, to: string): void => {
    aliases.set(from, [...(aliases.get(from) ?? []), to])
  }
  for (const tab of snapshot.tabs) {
    if ('parentTabId' in tab && tab.parentTabId && tab.parentTabId !== tab.id) {
      link(tab.id, tab.parentTabId)
      link(tab.parentTabId, tab.id)
    }
  }
  return rankTabsByStrip({
    groups: snapshot.tabGroups,
    layout: snapshot.tabGroupLayout,
    aliasesOf: (tabId) => aliases.get(tabId) ?? []
  })
}
