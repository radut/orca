import { basename } from '@/lib/path'
import { isWslUncPath } from '../../../../../../shared/file-access/wsl-paths'
import { isFolderRepo } from '../../../../../../shared/repository/repo-kind'
import type { Repo } from '../../../../../../shared/repository/repo-types'
import type { Worktree } from '../../../../../../shared/worktree/types'

/** The main checkout a task workspace can bring its changes into, or null where the action is hidden. */
export function bringChangesInMainCheckout(
  worktree: Worktree,
  repo: Repo | undefined,
  repoWorktrees: readonly Worktree[]
): Worktree | null {
  // SSH checkouts would need the snapshot to run on that machine; folders and task folders have no single repository.
  if (!repo || isFolderRepo(repo) || repo.connectionId || worktree.taskFolderId) {
    return null
  }
  // The host refuses WSL checkouts (its snapshot index lives on the Windows side), so hide it there.
  if (worktree.isMainWorktree || worktree.isBare || isWslUncPath(worktree.path)) {
    return null
  }
  return (
    repoWorktrees.find(
      (candidate) =>
        candidate.isMainWorktree &&
        !candidate.isBare &&
        (candidate.hostId ?? null) === (worktree.hostId ?? null)
    ) ?? null
  )
}

export function mainCheckoutName(main: Worktree): string {
  return basename(main.path) || main.displayName
}
