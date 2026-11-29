import type { Worktree } from '../../worktree/types'
import { getWorktreeHostIdentity } from '../../worktree/host-qualified-identity'
import {
  isHiddenByWorkspaceStatus,
  type WorkspaceRowFactReader,
  type WorkspaceRowFilters
} from '../../workspace-view/workspace-row-filters'

type HiddenStatusLaneInputs = {
  filters: WorkspaceRowFilters
  facts: WorkspaceRowFactReader<Worktree>
  parentByIdentity: ReadonlyMap<string, Worktree>
  /** The repository filter; a parent outside it is not followed, as ancestor injection does. */
  selectedRepoIds: ReadonlySet<string> | null
  /** Rows a reveal forces into the list stay, whatever their family's lane. */
  forcedIds: ReadonlySet<string>
  forcedIdentities: ReadonlySet<string>
}

function rootOf(row: Worktree, inputs: HiddenStatusLaneInputs): Worktree {
  const seen = new Set<string>()
  let root = row
  for (;;) {
    const identity = getWorktreeHostIdentity(root)
    const parent = inputs.parentByIdentity.get(identity)
    if (
      !parent ||
      seen.has(identity) ||
      (inputs.selectedRepoIds !== null && !inputs.selectedRepoIds.has(parent.repoId))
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
  return worktrees.filter(
    (row) =>
      inputs.forcedIds.has(row.id) ||
      inputs.forcedIdentities.has(getWorktreeHostIdentity(row)) ||
      !isHiddenByWorkspaceStatus(inputs.filters, inputs.facts, rootOf(row, inputs))
  )
}
