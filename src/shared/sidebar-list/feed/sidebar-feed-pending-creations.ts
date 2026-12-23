import type { ProjectWindowScope } from '../project-window-scope'
import type { SidebarFeedDomains } from './sidebar-feed-domains'
import type { SidebarFeedIndex } from './sidebar-feed-index'

/** Creations still waiting for their row: neither listed yet nor outside the window's project. */
export function feedPendingCreations(
  domains: SidebarFeedDomains,
  workspaces: SidebarFeedIndex['workspaces'],
  projectWindowScope: ProjectWindowScope | undefined
): { creationId: string; repoId: string }[] {
  if (projectWindowScope?.kind === 'pending') {
    return []
  }
  const listed = new Set(workspaces.map((entry) => entry.worktree.id))
  return [...domains.creations].flatMap(([creationId, creation]) =>
    (creation.worktreeId !== undefined && listed.has(creation.worktreeId)) ||
    (projectWindowScope?.kind === 'project' && creation.repoId !== projectWindowScope.repoId)
      ? []
      : [{ creationId, repoId: creation.repoId }]
  )
}
