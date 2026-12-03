import { activateAndRevealWorkspace } from '@/lib/workspace/activation/worktree-activation'
import { useAppStore } from '@/store/index'
import { isWorktreeListingDecidedByDefaultBranchHide } from '@/components/sidebar/worktree-list/listing/worktree-filter-visibility'
import { showDefaultBranchForReveal } from '@/components/sidebar/workspace-visibility/default-branch-visibility-actions'
import type { ExecutionHostId } from '../../../../../shared/execution-host/execution-host'

/** Navigate from a worktree reference in either sidebar back to the workspace surface. */
export function jumpToWorktreeFromSidebar(
  worktreeId: string,
  options?: { executionHostId?: ExecutionHostId }
): boolean {
  // Filters stay as set: the sidebar lists the active workspace anyway, marked hidden.
  const activated = activateAndRevealWorkspace(worktreeId, {
    navigationIntent: 'user-open',
    showWorkspaceList: true,
    ...(options?.executionHostId ? { executionHostId: options.executionHostId } : {})
  })
  if (activated === false) {
    return false
  }
  // Jumping to a default branch the saved hide removes is asking to see it. Checked after
  // activation: waking a Hide-sleeping target can leave the saved hide as its only exclusion.
  const activatedState = useAppStore.getState()
  const target = activatedState.getKnownWorktreeById?.(worktreeId, options?.executionHostId)
  if (
    activatedState.hideDefaultBranchWorkspace &&
    target &&
    isWorktreeListingDecidedByDefaultBranchHide(target)
  ) {
    showDefaultBranchForReveal()
  }
  return true
}
