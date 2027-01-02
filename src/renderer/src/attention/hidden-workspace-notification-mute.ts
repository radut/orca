import type { AppState } from '@/store/types'
import type { RuntimeStatuses } from '@/store/slices/runtime-status/views/runtime-status-owner'
import { getIndexedAllWorktrees } from '@/store/slices/worktrees/listing/worktree-catalog-index'
import { getIndexedRepoMap } from '@/store/repos/repository-catalog-index'
import { ALL_EXECUTION_HOSTS_SCOPE } from '../../../shared/execution-host/execution-host'
import { parseWorkspaceKey } from '../../../shared/workspace/identity/workspace-scope'
import { sidebarHasActiveFilters } from '@/lib/workspace/sidebar-visibility/sidebar-filter-actions'
import { computeVisibleWorktreeIds } from '@/lib/workspace/sidebar-visibility/compute-visible-worktrees'
import { buildVisibleWorktreeOptionsFromState } from '@/lib/workspace/sidebar-visibility/visible-worktree-options-from-state'
import { NO_HIDDEN_PROJECTS } from '../../../shared/project/catalog/hidden-projects'
import { selectVisibleSidebarFolderWorkspaces } from '../../../shared/sidebar-list/hosts/visible-folder-workspaces'
import {
  selectFolderWorkspaces,
  selectWorktreesByRepo
} from '@/store/workspaces/catalog/workspace-record-fields'

/** Apply sidebar kind filters with project/host filters lifted so lineage and host twins follow sidebar visibility. Muting suppresses unread/banner/sound/push.
 * Hide sleeping is lifted too: an alerting workspace is awake, so it could only silence alerts this renderer cannot see (a chat with no tab, a just-exited agent).
 * Fail open until settings/UI hydrate, or when the workspace is unknown. */
export function isWorkspaceNotificationMutedBySidebarFilters(
  state: AppState,
  statuses: RuntimeStatuses,
  workspaceId: string
): boolean {
  if (state.settings?.notifications?.notifyHiddenWorkspaces !== false || !state.persistedUIReady) {
    return false
  }
  const sleepFree = { ...state, showSleepingWorkspaces: true }
  if (!sidebarHasActiveFilters(sleepFree, { ignorePoppedOut: true })) {
    return false
  }
  const repoMap = getIndexedRepoMap(state.repos)
  const inputs = buildVisibleWorktreeOptionsFromState(sleepFree, statuses, repoMap)
  const scope = parseWorkspaceKey(workspaceId)
  if (scope?.type === 'folder') {
    const folder = selectFolderWorkspaces(state).find((item) => item.id === scope.folderWorkspaceId)
    // The sidebar's own folder pass with host filters lifted, so every Hide switch mutes alike.
    return (
      folder !== undefined &&
      selectVisibleSidebarFolderWorkspaces({
        folderWorkspaces: [folder],
        projectGroups: state.projectGroups,
        visibleHostIdSet: null,
        defaultHostId: inputs.defaultHostId,
        filters: inputs,
        pairedDeviceIdsByEnvironment: inputs.pairedDeviceIdsByEnvironment,
        workspaceStatuses: state.workspaceStatuses
      }).length === 0
    )
  }
  const known = getIndexedAllWorktrees(selectWorktreesByRepo(state)).some(
    (worktree) => worktree.id === workspaceId && !worktree.isArchived
  )
  if (!known) {
    return false
  }
  // Use the full sidebar pass (~0.2–0.3ms/1,000 workspaces) to preserve every rule that adds rows back.
  const visibleIds = computeVisibleWorktreeIds(selectWorktreesByRepo(state), [], {
    ...inputs,
    // Hiding a project, popped-out marker or unused bare store is a view choice, never a mute: its workspaces notify as if listed.
    hiddenProjects: NO_HIDDEN_PROJECTS,
    unusedBareStores: undefined,
    hidePoppedOutWorkspaces: false,
    filterRepoIds: [],
    workspaceHostScope: ALL_EXECUTION_HOSTS_SCOPE,
    visibleWorkspaceHostIds: null
  })
  return !visibleIds.includes(workspaceId)
}
