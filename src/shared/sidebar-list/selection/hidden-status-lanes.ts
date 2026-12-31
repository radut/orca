import type { WorktreeLineage } from '../../worktree/lineage-types'
import type { Worktree } from '../../worktree/types'
import { getWorktreeHostIdentity } from '../../worktree/host-qualified-identity'
import {
  isHiddenByWorkspaceStatus,
  type WorkspaceRowFactReader,
  type WorkspaceRowFilters
} from '../../workspace-view/workspace-row-filters'
import {
  getSidebarLineageParentsByIdentity,
  type SidebarLineageParentIdentities
} from '../lineage/worktree-lineage-projection'

type HiddenStatusLaneInputs = {
  filters: WorkspaceRowFilters
  facts: WorkspaceRowFactReader<Worktree>
  worktreeLineageById: Record<string, WorktreeLineage>
  ancestorByIdentity: ReadonlyMap<string, Worktree>
  lineageParentIdentities: SidebarLineageParentIdentities | undefined
  /** The repository filter; a parent outside it is not followed, as ancestor injection does. */
  selectedRepoIds: ReadonlySet<string> | null
  /** Rows a reveal forces into the list stay, whatever their family's lane. */
  forcedVisibleWorktreeIds: readonly string[] | undefined
  filterHiddenIdentities: ReadonlySet<string>
}

function rootOf(
  row: Worktree,
  parentByIdentity: ReadonlyMap<string, Worktree>,
  selectedRepoIds: ReadonlySet<string> | null
): Worktree {
  const seen = new Set<string>()
  let root = row
  for (;;) {
    const identity = getWorktreeHostIdentity(root)
    const parent = parentByIdentity.get(identity)
    if (
      !parent ||
      seen.has(identity) ||
      (selectedRepoIds !== null && !selectedRepoIds.has(parent.repoId))
    ) {
      return root
    }
    seen.add(identity)
    root = parent
  }
}

/** "Hide by status" hides a family with its root: every row is drawn in its root's status lane,
 * so a child in a hidden status stays under a shown parent and leaves with a hidden one. */
export function withoutHiddenStatusLanes(
  worktrees: Worktree[],
  inputs: HiddenStatusLaneInputs
): Worktree[] {
  if (!inputs.filters.hideWorkspacesByStatus) {
    return worktrees
  }
  const parentByIdentity = getSidebarLineageParentsByIdentity(
    inputs.worktreeLineageById,
    inputs.ancestorByIdentity,
    inputs.lineageParentIdentities
  )
  const forcedIds = new Set(inputs.forcedVisibleWorktreeIds)
  return worktrees.filter(
    (row) =>
      forcedIds.has(row.id) ||
      inputs.filterHiddenIdentities.has(getWorktreeHostIdentity(row)) ||
      !isHiddenByWorkspaceStatus(
        inputs.filters,
        inputs.facts,
        rootOf(row, parentByIdentity, inputs.selectedRepoIds)
      )
  )
}
