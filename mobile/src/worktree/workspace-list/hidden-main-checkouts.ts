import type { ExecutionHostId } from '../../../../src/shared/execution-host/execution-host'
import { resolveWorktreeHostId } from '../row-presentation/worktree-host-context-labels'
import type { FilterState, Worktree } from './workspace-list-types'
import { guessDefaultBranchWorkspace } from './workspace-row-filtering'

/** Default-branch checkouts the list leaves out on its shown hosts; their activity still ranks their
 * project under Recent, as getHiddenMainCheckouts does on the desktop. */
export function hiddenMainCheckouts(
  worktrees: readonly Worktree[],
  listed: readonly Worktree[],
  filters: Pick<FilterState, 'visibleHostIds'>,
  repoHostIdByRepoId: ReadonlyMap<string, ExecutionHostId>
): Worktree[] {
  const shown = new Set(listed)
  const { visibleHostIds } = filters
  return worktrees.filter(
    (w) =>
      !shown.has(w) &&
      (w.defaultBranch ?? guessDefaultBranchWorkspace(w)) &&
      (visibleHostIds === null ||
        visibleHostIds.includes(resolveWorktreeHostId(w, repoHostIdByRepoId)))
  )
}
