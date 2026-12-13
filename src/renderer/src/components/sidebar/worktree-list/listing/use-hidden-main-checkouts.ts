import { useMemo } from 'react'
import { useAppStore } from '@/store/index'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import type { Worktree } from '../../../../../../shared/worktree/types'
import { getHiddenMainCheckouts } from '../../../../../../shared/sidebar-list/selection/hidden-main-checkouts'
import {
  indexHiddenProjects,
  NO_HIDDEN_PROJECTS
} from '../../../../../../shared/project/catalog/hidden-projects'
import type { SectionRowsArgs } from './sidebar-list-model'

/** Main checkouts the row filters dropped; they hold their project's chats, so their activity still ranks it. */
export function useHiddenMainCheckouts({
  visibleReposForRows: repos,
  worktrees: visibleWorktrees,
  defaultHostId
}: Pick<
  SectionRowsArgs,
  'visibleReposForRows' | 'worktrees' | 'defaultHostId'
>): readonly Worktree[] {
  const worktreesByRepo = useAppStore(selectWorktreesByRepo)
  return useMemo(
    () => getHiddenMainCheckouts({ repos, worktreesByRepo, visibleWorktrees }, defaultHostId),
    [repos, visibleWorktrees, worktreesByRepo, defaultHostId]
  )
}

/** What the row plan hides: hidden projects (unless ignored) and main checkouts kept only for activity. */
export function useSectionRowHiding(
  args: Pick<
    SectionRowsArgs,
    'repos' | 'visibleReposForRows' | 'worktrees' | 'defaultHostId' | 'ignoreHiddenProjects'
  >
) {
  const activityOnlyWorktrees = useHiddenMainCheckouts(args)
  const { repos, defaultHostId, ignoreHiddenProjects } = args
  return useMemo(
    () => ({
      hiddenProjects: ignoreHiddenProjects
        ? NO_HIDDEN_PROJECTS
        : indexHiddenProjects(repos, defaultHostId),
      activityOnlyWorktrees
    }),
    [repos, defaultHostId, ignoreHiddenProjects, activityOnlyWorktrees]
  )
}
