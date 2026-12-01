import { useState } from 'react'
import { MOBILE_PROJECT_ADMISSION_RUNTIME_CAPABILITY } from '../../../../src/shared/remote-runtime/protocol/mobile-runtime-capabilities'
import { shouldPreserveWorkspaceSourceOnRepoChange } from '../../../../src/shared/new-workspace/workspace-source'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import { useOptionalRouteCapability } from '../../worktree/execution-hosts/use-route-capability'
import type { MobileWorkspaceRepo } from '../creation/forms/new-worktree-modal-types'
import type { useMobileComposerSource } from '../source-selection/use-mobile-composer-source'

type Composer = Pick<
  ReturnType<typeof useMobileComposerSource>,
  'linkedWorkItem' | 'handleClearSmartNameSelection'
>

/** Clone from the New workspace sheet: the paired host clones, then the sheet picks the new project. */
export function useNewWorkspaceClone(args: {
  client: RpcClient | null
  repos: readonly MobileWorkspaceRepo[]
  retryLoad: () => void
  setSelectedRepo: (repo: MobileWorkspaceRepo) => void
  composer: Composer
  onDone: () => void
}): { client: RpcClient | null; onCloned: (repoId: string) => void } {
  const { client, repos, retryLoad, setSelectedRepo, composer, onDone } = args
  const admits = useOptionalRouteCapability(MOBILE_PROJECT_ADMISSION_RUNTIME_CAPABILITY)
  const [pendingRepoId, setPendingRepoId] = useState<string | null>(null)
  // Adopt during render once repo.list shows it: the form never draws the old project after that.
  const cloned = pendingRepoId ? repos.find((repo) => repo.id === pendingRepoId) : undefined
  if (cloned) {
    setPendingRepoId(null)
    setSelectedRepo(cloned)
  }
  return {
    client: admits ? client : null,
    onCloned: (repoId) => {
      // The new project gets no source picked for another one.
      if (!shouldPreserveWorkspaceSourceOnRepoChange(composer.linkedWorkItem)) {
        composer.handleClearSmartNameSelection()
      }
      setPendingRepoId(repoId)
      retryLoad()
      onDone()
    }
  }
}
