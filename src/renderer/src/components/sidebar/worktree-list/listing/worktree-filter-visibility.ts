import { useAppStore } from '@/store'
import { readRuntimeStatuses } from '@/store/slices/runtime-status/views/runtime-status-owner'
import { getIndexedRepoMap } from '@/store/repos/repository-catalog-index'
import './visible-worktrees'
import { computeVisibleWorktrees } from './compute-visible-worktrees'
import { buildVisibleWorktreeOptionsFromState } from './visible-worktree-options-from-state'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import { getWorktreeHostIdentity } from '../../../../../../shared/worktree/host-qualified-identity'
import { isDefaultBranchWorkspace } from '../../../../../../shared/worktree/visibility/workspace-kinds'
import type { Worktree } from '../../../../../../shared/worktree/types'

/** True when the default-branch preference alone decides whether this row is listed. */
export function isWorktreeListingDecidedByDefaultBranchHide(worktree: Worktree): boolean {
  const state = useAppStore.getState()
  const repoMap = getIndexedRepoMap(state.repos)
  if (!isDefaultBranchWorkspace(worktree, repoMap.get(worktree.repoId))) {
    return false
  }
  const options = buildVisibleWorktreeOptionsFromState(state, readRuntimeStatuses(), repoMap)
  const identity = getWorktreeHostIdentity(worktree)
  const listed = (hideDefaultBranchWorkspace: boolean): boolean =>
    computeVisibleWorktrees(selectWorktreesByRepo(state), [], {
      ...options,
      hideDefaultBranchWorkspace
    }).some((row) => getWorktreeHostIdentity(row) === identity)
  return listed(false) && !listed(true)
}
