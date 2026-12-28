import type { Tab, TabGroup } from '../../../../../../shared/workspace-layout/tab-groups/tab-types'
import { moveTabInOrder } from '../../../../../../shared/workspace-layout/tab-groups/tab-strip-rank'

export type SidebarTabReorder = {
  kind: 'reorder'
  tabId: string
  groupId: string
  tabOrder: string[]
}

type WorkspaceTabs = { tabs: readonly Tab[]; groups: readonly TabGroup[] }

/** A row's tab: rows name a terminal by its entity id and a chat by its tab id. */
function tabOfRow(tabs: readonly Tab[], rowTabId: string | undefined): Tab | undefined {
  return rowTabId === undefined
    ? undefined
    : (tabs.find((tab) => tab.id === rowTabId) ?? tabs.find((tab) => tab.entityId === rowTabId))
}

/**
 * The tab reorder that puts the dragged row's tab where the target row's tab is, so the tab strip
 * follows the sidebar. Null when the rows share a tab, sit in different split groups, or would
 * cross the pinned boundary (pinned tabs always lead their strip).
 */
export function sidebarRowTabReorder(
  workspace: WorkspaceTabs,
  draggedRowTabId: string | undefined,
  targetRowTabId: string | undefined,
  placement: 'before' | 'after'
): SidebarTabReorder | null {
  const dragged = tabOfRow(workspace.tabs, draggedRowTabId)
  const target = tabOfRow(workspace.tabs, targetRowTabId)
  if (!dragged || !target || dragged.id === target.id || dragged.groupId !== target.groupId) {
    return null
  }
  if (Boolean(dragged.isPinned) !== Boolean(target.isPinned)) {
    return null
  }
  const group = workspace.groups.find((candidate) => candidate.id === target.groupId)
  if (!group) {
    return null
  }
  const order = group.tabOrder.filter((id) => id !== dragged.id)
  const targetIndex = order.indexOf(target.id)
  if (targetIndex === -1) {
    return null
  }
  const beforeTabId = placement === 'before' ? target.id : (order[targetIndex + 1] ?? null)
  const tabOrder = moveTabInOrder(group.tabOrder, dragged.id, beforeTabId)
  return tabOrder ? { kind: 'reorder', tabId: dragged.id, groupId: group.id, tabOrder } : null
}
