import { useCallback, useMemo } from 'react'
import { useAppStateValue } from '@/store/retained-views/app-state-view'
import { useAgentPresentation } from './useWorktreeAgentRows'
import type { Tab, TabGroup } from '../../../../../../shared/workspace-layout/tab-groups/tab-types'
import {
  orderByTabStrip,
  rankTabsByStrip
} from '../../../../../../shared/workspace-layout/tab-groups/tab-strip-rank'

// Shared empties: a fresh [] reads as a change on every store update.
const NO_TABS: Tab[] = []
const NO_GROUPS: TabGroup[] = []
const NO_ORDER: string[] = []
const LEGACY_GROUP = 'legacy-strip'

/** Root agent keys in the workspace's tab order: dragging a tab moves its agent rows. */
export function useTabOrderedAgentRoots(
  worktreeId: string,
  roots: readonly string[],
  tabIdOfRoot: (key: string) => string | undefined
): readonly string[] {
  const tabs = useAppStateValue((s) => s.unifiedTabsByWorktree[worktreeId] ?? NO_TABS)
  const groups = useAppStateValue((s) => s.groupsByWorktree[worktreeId] ?? NO_GROUPS)
  const layout = useAppStateValue((s) => s.layoutByWorktree[worktreeId])
  const legacyOrder = useAppStateValue((s) => s.tabBarOrderByWorktree[worktreeId] ?? NO_ORDER)
  const ranks = useMemo(() => {
    const entityIdsByTabId = new Map(tabs.map((tab) => [tab.id, [tab.entityId]]))
    // A restored workspace draws the legacy strip until its groups hydrate.
    const strips = groups.length > 0 ? groups : [{ id: LEGACY_GROUP, tabOrder: legacyOrder }]
    return rankTabsByStrip({
      groups: strips,
      layout: groups.length > 0 ? layout : undefined,
      aliasesOf: (tabId) => entityIdsByTabId.get(tabId) ?? NO_ORDER
    })
  }, [tabs, groups, layout, legacyOrder])
  return useMemo(() => orderByTabStrip(roots, tabIdOfRoot, ranks), [roots, tabIdOfRoot, ranks])
}

/** The workspace's root agent rows, in its tab order. */
export function useWorktreeTabOrderedRoots(worktreeId: string): readonly string[] {
  const projectedRoots = useAgentPresentation(
    `roots\0${worktreeId}`,
    useCallback((p) => p.display.roots(worktreeId), [worktreeId])
  )
  const projection = useAppStateValue((state) => state.agentStatusByPaneKey.projection)
  const tabIdOfRoot = useCallback((key: string) => projection.row(key)?.tab.id, [projection])
  return useTabOrderedAgentRoots(worktreeId, projectedRoots, tabIdOfRoot)
}
