import { useCallback } from 'react'
import { useAppStore } from '@/store/index'
import { reorderTabInGroup } from '@/runtime/workspace-layout/commands/tab-group-layout-owner-commands'
import { sidebarRowTabReorder } from './sidebar-agent-row-reorder'

export type SidebarAgentRowMove = (
  draggedKey: string,
  targetKey: string,
  placement: 'before' | 'after'
) => boolean

/** Moves a root agent row by moving its tab, through the same reorder the tab strip commits. */
export function useSidebarAgentRowMove(worktreeId: string): SidebarAgentRowMove {
  return useCallback(
    (draggedKey, targetKey, placement) => {
      const state = useAppStore.getState()
      const tabIdOf = (key: string): string | undefined =>
        state.agentStatusByPaneKey.projection.row(key)?.tab.id
      const reorder = sidebarRowTabReorder(
        {
          tabs: state.unifiedTabsByWorktree[worktreeId] ?? [],
          groups: state.groupsByWorktree[worktreeId] ?? []
        },
        tabIdOf(draggedKey),
        tabIdOf(targetKey),
        placement
      )
      if (!reorder) {
        return false
      }
      reorderTabInGroup(worktreeId, reorder)
      return true
    },
    [worktreeId]
  )
}
