import type { Worktree } from '../../worktree/types'
import { getWorktreeHostIdentity } from '../../worktree/host-qualified-identity'

/** The feed's rows by id (first host wins), unarchived rows by host identity, and rows per project. */
export function indexFeedWorktrees(allWorktrees: readonly Worktree[]): {
  worktreeMap: Map<string, Worktree>
  ancestorByIdentity: Map<string, Worktree>
  worktreesByRepo: Record<string, Worktree[]>
} {
  const worktreeMap = new Map<string, Worktree>()
  const ancestorByIdentity = new Map<string, Worktree>()
  const worktreesByRepo: Record<string, Worktree[]> = {}
  for (const worktree of allWorktrees) {
    if (!worktreeMap.has(worktree.id)) {
      worktreeMap.set(worktree.id, worktree)
    }
    if (!worktree.isArchived) {
      ancestorByIdentity.set(getWorktreeHostIdentity(worktree), worktree)
    }
    const repoWorktrees = worktreesByRepo[worktree.repoId]
    if (repoWorktrees) {
      repoWorktrees.push(worktree)
    } else {
      worktreesByRepo[worktree.repoId] = [worktree]
    }
  }
  return { worktreeMap, ancestorByIdentity, worktreesByRepo }
}
