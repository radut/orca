import { useMemo } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { selectVisibleSidebarFolderWorkspaces } from '../../../../../../shared/sidebar-list/hosts/visible-folder-workspaces'
import type { FolderWorkspace } from '../../../../../../shared/folder-workspaces/folder-workspace-types'
import { getFolderWorkspaceHostIdentity } from '../../../../../../shared/folder-workspaces/folder-workspace-worktree'
import {
  withoutRelayedWslCopies,
  type RelayedWslCopies
} from '../../../../../../shared/remote-runtime/relay/relayed-wsl-listed-copies'
import type { ProjectGroup } from '../../../../../../shared/project/groups/project-group-types'
import type { WorkspaceStatusDefinition } from '../../../../../../shared/worktree/types'
import type { Repo } from '../../../../../../shared/repository/repo-types'
import {
  getRepoExecutionHostId,
  type ExecutionHostId
} from '../../../../../../shared/execution-host/execution-host'
import type { SidebarWorktreeFilters } from './use-filters'
import type { filterFolderWorkspacesFromOtherDevices } from '../../../../../../shared/workspace-view/workspace-creator-visibility'
import {
  canHidePoppedOut,
  currentWindowKey
} from '@/lib/workspace/ownership/window-ownership-client'
import { useWindowOwnershipIndex } from '@/lib/workspace/ownership/window-ownership-index'
import {
  withoutPoppedOutFolderWorkspaces,
  withoutPoppedOutRepos
} from '../../../../../../shared/sidebar-list/windows/popped-out-workspace-filter'
import { withoutBotListedFolderWorkspaces } from '../../../../../../shared/sidebar-list/selection/visible-worktrees'
import { keepForcedFolderWorkspaces } from '../../../../../../shared/sidebar-list/project-window-folder-scope'
import {
  filterProjectGroupsForVisibleHosts,
  getVisibleSidebarHostIdSet
} from '../../../../../../shared/sidebar-list/hosts/host-filtering'

const NO_PAIRED_DEVICES: ReadonlyMap<string, string> = new Map()

/** Folder rows the sidebar shows; pairedDevices only when hiding other devices, statuses only when hiding by status. */
export function visibleSidebarFolders(
  folders: readonly FolderWorkspace[],
  groups: readonly ProjectGroup[],
  visibleHosts: ReadonlySet<ExecutionHostId> | null,
  defaultHostId: ExecutionHostId,
  botListed: ReadonlySet<string> | undefined,
  pairedDevices: ReadonlyMap<string, string> | undefined,
  status?: {
    hideWorkspacesByStatus?: boolean
    hiddenWorkspaceStatusIds?: readonly string[]
    workspaceStatuses: readonly WorkspaceStatusDefinition[]
  }
): readonly FolderWorkspace[] {
  return selectVisibleSidebarFolderWorkspaces({
    folderWorkspaces: folders,
    botListedWorktreeIdentities: botListed,
    projectGroups: groups,
    visibleHostIdSet: visibleHosts,
    defaultHostId,
    filters: {
      hideWorkspacesFromOtherDevices: pairedDevices !== undefined,
      hideWorkspacesByStatus: status?.hideWorkspacesByStatus === true,
      hiddenWorkspaceStatusIds: status?.hiddenWorkspaceStatusIds ?? []
    },
    pairedDeviceIdsByEnvironment: pairedDevices ?? NO_PAIRED_DEVICES,
    workspaceStatuses: status?.workspaceStatuses ?? []
  })
}

// Apply host/device scope consistently to repos, project groups and folder workspaces.
export function useSidebarHostVisibleScope(args: {
  filterState: SidebarWorktreeFilters['filterState']
  defaultHostId: ExecutionHostId
  repos: readonly Repo[]
  projectGroups: readonly ProjectGroup[]
  folderWorkspaces: readonly FolderWorkspace[]
  pairedDeviceIdsByEnvironment: Parameters<typeof filterFolderWorkspacesFromOtherDevices>[1]
  /** Listed under their bot instead (compute-visible-worktrees.ts). */
  botListedWorktreeIdentities?: ReadonlySet<string>
  relayedWslCopies?: RelayedWslCopies
  /** Listed despite the host and device filters, tagged Hidden (the active workspace). */
  forcedVisibleIdentities?: readonly string[]
}) {
  const { filterState, defaultHostId, repos, projectGroups, folderWorkspaces } = args
  const {
    visibleWorkspaceHostIds,
    workspaceHostScope,
    hideWorkspacesFromOtherDevices,
    hideWorkspacesByStatus,
    hiddenWorkspaceStatusIds,
    hidePoppedOutWorkspaces: rawHidePoppedOutWorkspaces
  } = filterState
  const workspaceStatuses = useAppStoreKey('workspaceStatuses')
  const hidePoppedOutWorkspaces = rawHidePoppedOutWorkspaces === true && canHidePoppedOut()
  const ownershipIndex = useWindowOwnershipIndex()
  const thisWindowKey = currentWindowKey()
  const visibleHostIdSet = useMemo(
    () => getVisibleSidebarHostIdSet(visibleWorkspaceHostIds, workspaceHostScope),
    [visibleWorkspaceHostIds, workspaceHostScope]
  )
  const visibleReposForRows = useMemo(() => {
    const hostVisibleRepos = !visibleHostIdSet
      ? repos
      : repos.filter((repo) => {
          const hostId =
            repo.connectionId || repo.executionHostId ? getRepoExecutionHostId(repo) : defaultHostId
          return visibleHostIdSet.has(hostId)
        })
    return withoutPoppedOutRepos(
      hostVisibleRepos,
      hidePoppedOutWorkspaces,
      ownershipIndex,
      defaultHostId,
      thisWindowKey
    )
  }, [
    defaultHostId,
    hidePoppedOutWorkspaces,
    ownershipIndex,
    repos,
    thisWindowKey,
    visibleHostIdSet
  ])
  const hostVisibleProjectGroups = useMemo(
    () => filterProjectGroupsForVisibleHosts(projectGroups, visibleHostIdSet, defaultHostId),
    [defaultHostId, projectGroups, visibleHostIdSet]
  )
  const folderScope = useMemo(() => {
    const candidates = withoutBotListedFolderWorkspaces(
      folderWorkspaces,
      args.botListedWorktreeIdentities
    )
    const visible = visibleSidebarFolders(
      candidates,
      projectGroups,
      visibleHostIdSet,
      defaultHostId,
      undefined,
      hideWorkspacesFromOtherDevices ? args.pairedDeviceIdsByEnvironment : undefined,
      { hideWorkspacesByStatus, hiddenWorkspaceStatusIds, workspaceStatuses }
    )
    return keepForcedFolderWorkspaces({
      candidates,
      visible: new Set(visible),
      visibleProjectGroups: hostVisibleProjectGroups,
      projectGroups,
      defaultHostId,
      forcedVisibleIdentities: args.forcedVisibleIdentities
    })
  }, [
    args.botListedWorktreeIdentities,
    args.forcedVisibleIdentities,
    args.pairedDeviceIdsByEnvironment,
    defaultHostId,
    folderWorkspaces,
    hiddenWorkspaceStatusIds,
    hideWorkspacesByStatus,
    hideWorkspacesFromOtherDevices,
    hostVisibleProjectGroups,
    projectGroups,
    visibleHostIdSet,
    workspaceStatuses
  ])
  const visibleFolderWorkspacesForRows = useMemo(
    () =>
      withoutRelayedWslCopies(
        withoutPoppedOutFolderWorkspaces(
          folderScope.visibleFolderWorkspaces,
          hidePoppedOutWorkspaces,
          ownershipIndex,
          thisWindowKey
        ),
        getFolderWorkspaceHostIdentity,
        args.relayedWslCopies
      ),
    [args.relayedWslCopies, folderScope, hidePoppedOutWorkspaces, ownershipIndex, thisWindowKey]
  )

  return {
    visibleReposForRows,
    visibleProjectGroupsForRows: folderScope.visibleProjectGroups,
    visibleFolderWorkspacesForRows,
    filterHiddenFolderIdentities: folderScope.filterHiddenIdentities
  }
}
