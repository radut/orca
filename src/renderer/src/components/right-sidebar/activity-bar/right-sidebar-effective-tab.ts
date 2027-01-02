import type { ActiveRightSidebarTab } from '#shared/ui-chrome/ui-chrome-types'
import type { ActivityBarItem } from './activity-bar-buttons'
import { isPanelActivityId } from './activity-bar-item-id'

type ResolveRightSidebarEffectiveTabParams = {
  normalizedActiveTab: ActiveRightSidebarTab
  visibleItems: readonly Pick<ActivityBarItem, 'id'>[]
  activeFolderWorkspaceKey: string | null
  rememberedFolderTab: ActiveRightSidebarTab | null | undefined
  /** A bot's page or a group home opens on its first tab (Home) until a tab is picked there. */
  leadWithFirstTab?: boolean
}

export function resolveRightSidebarEffectiveTab({
  normalizedActiveTab,
  visibleItems,
  activeFolderWorkspaceKey,
  rememberedFolderTab,
  leadWithFirstTab = false
}: ResolveRightSidebarEffectiveTabParams): ActiveRightSidebarTab {
  // A launcher opens elsewhere, so it never holds the panel.
  const panelTabs = visibleItems.map((item) => item.id).filter(isPanelActivityId)
  if (panelTabs.length === 0) {
    throw new Error('Right sidebar activity items must include at least one visible tab')
  }

  const isVisible = (tab: ActiveRightSidebarTab): boolean => panelTabs.includes(tab)

  if (activeFolderWorkspaceKey && rememberedFolderTab && isVisible(rememberedFolderTab)) {
    return rememberedFolderTab
  }

  if (leadWithFirstTab) {
    return panelTabs[0]
  }

  if (isVisible(normalizedActiveTab)) {
    return normalizedActiveTab
  }

  return panelTabs[0]
}
