import { useMemo } from 'react'
import { composeWorktreeId, getRepoIdFromWorktreeId } from '../../../../../shared/worktree/id'
import {
  getRepoExecutionHostId,
  getRepoSshConnectionId,
  getWorktreeExecutionHostId,
  parseExecutionHostId
} from '../../../../../shared/execution-host/execution-host'
import { useAppStore } from '../../../store/index'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useAppStoreWithHostStatuses } from '../../../store/slices/runtime-status/views/use-runtime-status-view'
import { selectRuntimeAwareSshStatus } from '../../../store/slices/ssh/runtime-environment-ssh-selectors'
import {
  worktreeHostMatchOptions,
  worktreeMatchesHost
} from '../../../store/slices/worktrees/listing/worktree-host-ownership'
import { runtimeTargetForOwnerEnvironment } from '@/runtime/rpc/targets/runtime-client-target'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import type { Repo } from '../../../../../shared/repository/repo-types'
import type { Worktree } from '../../../../../shared/worktree/types'
import type { RuntimeFileOperationArgs } from '@/runtime/files/runtime-file-client-types'

const EMPTY_WORKTREES: Worktree[] = []

/** The repo's worktree that settings read files from (the active one, else the main one) and how to reach it on its host. */
export function useRepoWorktreeFileContext(repo: Repo) {
  const activeWorktreeId = useAppStoreKey('activeWorktreeId')
  const repos = useAppStoreKey('repos')
  const allWorktreesForRepo = useAppStore(
    (state) => selectWorktreesByRepo(state)[repo.id] ?? EMPTY_WORKTREES
  )
  // Paths belong to the repo row’s host, independent of focused host.
  const repoHostId = getRepoExecutionHostId(repo)
  const repoHost = parseExecutionHostId(repoHostId)
  const runtimeEnvironmentId = repoHost?.kind === 'runtime' ? repoHost.environmentId : null
  const connectionId = getRepoSshConnectionId(repo) ?? undefined
  const worktreesForRepo = useMemo(() => {
    const options = worktreeHostMatchOptions({ repos }, repo.id, repoHostId)
    return allWorktreesForRepo.filter((worktree) =>
      worktreeMatchesHost(worktree, repoHostId, options)
    )
  }, [allWorktreesForRepo, repo.id, repoHostId, repos])
  const sshConnectionStatus = useAppStoreWithHostStatuses((state, statuses) =>
    connectionId
      ? selectRuntimeAwareSshStatus(state, statuses, runtimeEnvironmentId, connectionId)
      : null
  )
  const targetWorktree = useMemo((): Pick<Worktree, 'id' | 'path' | 'hostId'> => {
    if (activeWorktreeId && getRepoIdFromWorktreeId(activeWorktreeId) === repo.id) {
      const active = worktreesForRepo.find((worktree) => worktree.id === activeWorktreeId)
      if (active) {
        return active
      }
      // Another host’s active row cannot lend this repo its worktree ID.
      if (!allWorktreesForRepo.some((worktree) => worktree.id === activeWorktreeId)) {
        return { id: activeWorktreeId, path: repo.path }
      }
    }
    return (
      worktreesForRepo.find((worktree) => worktree.isMainWorktree) ??
      worktreesForRepo.find((worktree) => worktree.path === repo.path) ??
      worktreesForRepo[0] ?? { id: composeWorktreeId(repo.id, repo.path), path: repo.path }
    )
  }, [activeWorktreeId, allWorktreesForRepo, repo.id, repo.path, worktreesForRepo])
  const targetWorktreeId = targetWorktree.id
  const targetRootPath = targetWorktree.path
  const targetHostId = getWorktreeExecutionHostId(targetWorktree, repo)
  const fileContext = useMemo(
    (): RuntimeFileOperationArgs => ({
      target: runtimeTargetForOwnerEnvironment(runtimeEnvironmentId),
      worktreeId: targetWorktreeId,
      worktreePath: targetRootPath,
      connectionId
    }),
    [connectionId, runtimeEnvironmentId, targetRootPath, targetWorktreeId]
  )
  return {
    connectionId,
    runtimeEnvironmentId,
    sshConnectionStatus,
    targetWorktreeId,
    targetRootPath,
    targetHostId,
    fileContext
  }
}
