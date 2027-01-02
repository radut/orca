import type { ActiveRightSidebarTab } from '#shared/ui-chrome/ui-chrome-types'

/** Git Graph opens an editor tab instead of a sidebar panel, so it is never the sidebar's tab. */
export const GIT_GRAPH_ACTIVITY_ID = 'git-graph' as const
export type ActivityBarItemId = ActiveRightSidebarTab | typeof GIT_GRAPH_ACTIVITY_ID

export function isPanelActivityId(id: ActivityBarItemId): id is ActiveRightSidebarTab {
  return id !== GIT_GRAPH_ACTIVITY_ID
}
