import { useState } from 'react'
import type { MobileWorkspaceRepo } from '../creation/forms/new-worktree-modal-types'

/** After a clone, reload the host's projects and pick the new one once repo.list shows it. */
export function useClonedRepoSelection(args: {
  repos: readonly MobileWorkspaceRepo[]
  retryLoad: () => void
  setSelectedRepo: (repo: MobileWorkspaceRepo) => void
}): (repoId: string) => void {
  const { repos, retryLoad, setSelectedRepo } = args
  const [pendingRepoId, setPendingRepoId] = useState<string | null>(null)
  // Adopt during render: the form never draws the old project after the listing has the new one.
  const cloned = pendingRepoId ? repos.find((repo) => repo.id === pendingRepoId) : undefined
  if (cloned) {
    setPendingRepoId(null)
    setSelectedRepo(cloned)
  }
  return (repoId: string) => {
    setPendingRepoId(repoId)
    retryLoad()
  }
}
