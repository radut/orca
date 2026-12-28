import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { useAppStore } from '@/store'
import { useTranslate } from '@/i18n/use-translate'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import { getResourceExecutionHostIdForWorktree } from '@/lib/workspace/ownership/worktree-runtime-owner'
import {
  workspaceOwnerKeys,
  type WorktreeRuntimeOwnerState
} from '@/lib/workspace/ownership/worktree-runtime-owner-state'
import {
  ensureLocalRuntimeCapabilities,
  readLocalRuntimeCapabilitiesOrUnknown,
  subscribeLocalRuntimeCapabilityObservation
} from '@/runtime/hosts/capabilities/local-runtime-capabilities'
import {
  isRuntimeHostContactRevoked,
  lastVerifiedRuntimeStatus
} from '../../../../../../../shared/remote-runtime/host-status/runtime-host-status'
import {
  LOCAL_EXECUTION_HOST_ID,
  parseExecutionHostId,
  toRuntimeExecutionHostId,
  type ExecutionHostId
} from '../../../../../../../shared/execution-host/execution-host'
import type { Worktree } from '../../../../../../../shared/worktree/types'
import type { FolderWorkspace } from '../../../../../../../shared/folder-workspaces/folder-workspace-types'
import { getFolderWorkspaceWorktree } from '../../../../../../../shared/folder-workspaces/folder-workspace-worktree'
import type { ProjectGroup } from '../../../../../../../shared/project/groups/project-group-types'
import type { Repo } from '../../../../../../../shared/repository/repo-types'
import { resolveQualifiedIndexedFolderWorkspace } from '@/store/workspaces/catalog/folder-workspace-record-index'
import type { NativeChatForkHostInput } from './native-chat-fork-window-choices'
import { useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'

/** This computer and every paired host, with what each advertises while it is connected. */
export function useNativeChatForkHosts(): NativeChatForkHostInput[] {
  const t = useTranslate()
  const environments = useAppStoreKey('runtimeEnvironments')
  // One line per connected host ("id\tcaps"): a status update re-renders only when capabilities change.
  const advertised = useAppStoreFields(
    ['runtimeEnvironments', 'runtimeStatusByEnvironmentId'],
    (state) =>
      state.runtimeEnvironments
        .flatMap((environment) => {
          const entry = state.runtimeStatusByEnvironmentId.get(environment.id)
          // A lost connection blocks picking the host; its last capabilities don't make it reachable.
          const status =
            isRuntimeHostContactRevoked(entry) || entry?.snapshot?.transport === 'disconnected'
              ? null
              : lastVerifiedRuntimeStatus(entry)
          return status ? [`${environment.id}\t${(status.capabilities ?? []).join(' ')}`] : []
        })
        .join('\n')
  )
  const local = useSyncExternalStore(
    subscribeLocalRuntimeCapabilityObservation,
    readLocalRuntimeCapabilitiesOrUnknown
  )
  useEffect(() => {
    void ensureLocalRuntimeCapabilities()
  }, [])
  return useMemo(() => {
    const capabilitiesById = new Map<string, string[]>()
    for (const line of advertised.split('\n').filter(Boolean)) {
      const [id = '', capabilities = ''] = line.split('\t')
      capabilitiesById.set(id, capabilities.split(' ').filter(Boolean))
    }
    const remote = environments.map((environment): NativeChatForkHostInput => ({
      id: toRuntimeExecutionHostId(environment.id),
      label: environment.name,
      capabilities: capabilitiesById.get(environment.id) ?? null
    }))
    return [
      {
        id: LOCAL_EXECUTION_HOST_ID,
        label: t('components.native-chat.fork.window.thisComputer', 'This computer'),
        capabilities: local ?? []
      },
      ...remote
    ]
  }, [advertised, environments, local, t])
}

const rowKey = (worktree: Pick<Worktree, 'hostId' | 'repoId' | 'id'>): string =>
  // JSON escapes a newline a discovered worktree's path can hold, so the joined list splits cleanly.
  JSON.stringify([worktree.hostId ?? '', worktree.repoId, worktree.id])

/** Folder workspaces as `hostId` runs them, resolved as the launch resolves them: a folder's host can
 *  come from its project group, and ids repeat. */
function hostFolderRows(
  catalog: {
    worktreesByRepo: Readonly<Record<string, readonly Worktree[]>>
    folderWorkspaces: readonly FolderWorkspace[]
    projectGroups: readonly ProjectGroup[]
    repos: readonly Repo[]
  },
  hostId: ExecutionHostId
): Worktree[] {
  const { folderWorkspaces } = catalog
  return [...new Set(folderWorkspaces.map((workspace) => workspace.id))].flatMap((id) => {
    const result = resolveQualifiedIndexedFolderWorkspace(catalog, id, hostId)
    return result.kind === 'selected'
      ? [getFolderWorkspaceWorktree(result.value.workspace, result.value)]
      : []
  })
}

/** Keys (stamped host, repo and id) of the worktrees and folder workspaces whose owner is `hostId`,
 *  leaving out the chat's own. */
function worktreeKeysOnHost(
  state: WorktreeRuntimeOwnerState,
  folderRows: readonly Worktree[],
  hostId: ExecutionHostId,
  source: { hostId: ExecutionHostId; worktreeId: string }
): string {
  // The row's own host first: ids repeat across hosts, and focus must not move a row between them.
  const ownerOf = (worktree: Pick<Worktree, 'id' | 'hostId'>): ExecutionHostId =>
    parseExecutionHostId(worktree.hostId)?.id ??
    getResourceExecutionHostIdForWorktree(state, worktree.id)
  const listed = [
    ...Object.values(selectWorktreesByRepo(state) ?? {})
      .flat()
      .filter((worktree) => (state.repos ?? []).some((repo) => repo.id === worktree.repoId)),
    ...folderRows
  ]
  return listed
    .filter((worktree) => {
      const owner = ownerOf(worktree)
      return owner === hostId && !(owner === source.hostId && worktree.id === source.worktreeId)
    })
    .map(rowKey)
    .join('\n')
}

/** The workspaces that run on `hostId`, by name, leaving out the chat's own. */
export function useNativeChatForkHostWorktrees(
  hostId: ExecutionHostId,
  sourceHostId: ExecutionHostId,
  sourceWorktreeId: string
): Worktree[] {
  const worktreesByRepo = useAppStore(selectWorktreesByRepo)
  const folderWorkspaces = useAppStoreKey('folderWorkspaces')
  const projectGroups = useAppStoreKey('projectGroups')
  const repos = useAppStoreKey('repos')
  const folderRows = useMemo(
    () => hostFolderRows({ worktreesByRepo, folderWorkspaces, projectGroups, repos }, hostId),
    [folderWorkspaces, hostId, projectGroups, repos, worktreesByRepo]
  )
  // Hostless rows fall back to focus-dependent ownership, so track every owner input.
  const keys = useAppStoreFields(workspaceOwnerKeys, (state) =>
    worktreeKeysOnHost(state, folderRows, hostId, {
      hostId: sourceHostId,
      worktreeId: sourceWorktreeId
    })
  )
  return useMemo(() => {
    const wanted = new Set(keys.split('\n'))
    return [...Object.values(worktreesByRepo).flat(), ...folderRows]
      .filter((worktree) => wanted.has(rowKey(worktree)))
      .sort((left, right) => left.displayName.localeCompare(right.displayName))
  }, [folderRows, keys, worktreesByRepo])
}
