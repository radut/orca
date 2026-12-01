import { useEffect, useState } from 'react'
import type { MobileWorkspaceRepo } from '../creation/forms/new-worktree-modal-types'

/** After a clone, reload the host's projects and pick the new one once repo.list shows it. */
export function useClonedRepoSelection(args: {
  repos: readonly MobileWorkspaceRepo[]
  retryLoad: () => void
  selectRepo: (repo: MobileWorkspaceRepo) => void
}): (repoId: string) => void {
  const { repos, retryLoad, selectRepo } = args
  const [pendingRepoId, setPendingRepoId] = useState<string | null>(null)
  useEffect(() => {
    if (!pendingRepoId) {
      return
    }
    const cloned = repos.find((repo) => repo.id === pendingRepoId)
    if (cloned) {
      setPendingRepoId(null)
      selectRepo(cloned)
    }
  }, [pendingRepoId, repos, selectRepo])
  return (repoId: string) => {
    setPendingRepoId(repoId)
    retryLoad()
  }
}
