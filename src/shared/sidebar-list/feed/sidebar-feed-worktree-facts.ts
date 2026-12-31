import type { ExecutionHostId } from '../../execution-host/execution-host'
import { hiddenProjectRowFacts, type HiddenProjects } from '../../project/catalog/hidden-projects'
import { isWorkspaceOwnedBySomeoneElse } from '../../workspace-view/workspace-creator-visibility'
import {
  worktreeFacts,
  type WorkspaceRowFactReader
} from '../../workspace-view/workspace-row-filters'
import { getWorktreeHostIdentity } from '../../worktree/host-qualified-identity'
import type { WorkspaceStatusDefinition, Worktree } from '../../worktree/types'
import { isIdleWorkspaceActivity } from '../feed-facts/workspace-activity-facts'
import type { createPoppedOutOwnershipFilter } from '../windows/popped-out-workspace-filter'
import type { SidebarFeedDomains } from './sidebar-feed-domains'
import {
  feedPairedDeviceIdsByEnvironment,
  feedWorktreeHostId,
  type SidebarFeedIndex
} from './sidebar-feed-index'
import type { SidebarFeedWorkspace } from './sidebar-feed-worktrees'

/** The row facts the feed planner filters its worktrees by, read off the feed's published domains. */
export function feedWorktreeRowFacts(args: {
  domains: SidebarFeedDomains
  index: SidebarFeedIndex
  defaultHostId: ExecutionHostId
  hiddenProjects: HiddenProjects
  workspaceStatuses: readonly WorkspaceStatusDefinition[]
  factsOf: (worktree: Worktree) => SidebarFeedWorkspace['facts'] | undefined
  ownershipFilter: ReturnType<typeof createPoppedOutOwnershipFilter>
  resolveWorktreeHostId: (worktree: Worktree) => ExecutionHostId
  retained: ReadonlySet<string>
}): WorkspaceRowFactReader<Worktree> {
  const { domains, index, defaultHostId, factsOf, ownershipFilter, resolveWorktreeHostId } = args
  const pairedDeviceIdsByEnvironment = feedPairedDeviceIdsByEnvironment(domains)
  const hostId = (worktree: Worktree) => feedWorktreeHostId(index, worktree, defaultHostId)
  return {
    isArchived: (worktree) => worktree.isArchived,
    ...hiddenProjectRowFacts(args.hiddenProjects),
    isFolderWorkspace: () => false,
    repoId: (worktree) => worktree.repoId,
    hostId,
    isOtherClient: (worktree) =>
      isWorkspaceOwnedBySomeoneElse(worktree, pairedDeviceIdsByEnvironment),
    isDefaultBranch: (worktree) => factsOf(worktree)?.defaultBranch === true,
    isAutomationCreated: (worktree) => factsOf(worktree)?.automationCreated === true,
    isCliCreated: (worktree) => factsOf(worktree)?.cliCreated === true,
    isDetachedHead: (worktree) => factsOf(worktree)?.detachedHead === true,
    ...worktreeFacts(args.workspaceStatuses, hostId),
    isSleeping: (worktree) => {
      if (ownershipFilter.isWorktreeForeignOwned(worktree, resolveWorktreeHostId(worktree))) {
        return false
      }
      const identity = getWorktreeHostIdentity(worktree)
      const activity = domains.activity.get(identity)
      return !args.retained.has(identity) && (!activity || isIdleWorkspaceActivity(activity))
    }
  }
}
