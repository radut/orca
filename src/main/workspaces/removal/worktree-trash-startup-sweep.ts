import type { Repo } from '../../../shared/repository/repo-types'
import type { GlobalSettings } from '../../../shared/settings/global-settings-types'
import { worktreeRemovalLifetime } from './worktree-removal-lifetime'

/** Sweeps worktree directories left in trash across crashes, in the background. */
export function sweepLeftoverWorktreeTrash(store: {
  getRepos(): readonly Repo[]
  getSettings(): Pick<GlobalSettings, 'workspaceDir' | 'nestWorkspaces'>
}): void {
  void import('./worktree-trash')
    .then(async ({ collectWorktreeTrashSweepRoots, sweepStaleWorktreeTrash }) =>
      sweepStaleWorktreeTrash(
        await collectWorktreeTrashSweepRoots(store.getRepos(), store.getSettings(), {
          signal: worktreeRemovalLifetime.signal
        }),
        { signal: worktreeRemovalLifetime.signal }
      )
    )
    .catch((error) => {
      console.warn('[worktrees] Failed to sweep leftover worktree directories:', error)
    })
}
