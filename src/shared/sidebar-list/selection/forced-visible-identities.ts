import type { Worktree } from '../../worktree/types'
import { getWorktreeHostIdentity } from '../../worktree/host-qualified-identity'
import { isWorktreeRetiredByRemoval } from '../../worktree/removal/removal-visibility'

const NO_FILTER_HIDDEN_IDENTITIES: ReadonlySet<string> = new Set()

/** Appends each forced row the filters left out (never archived, bot-listed or in a hidden project).
 *  Returns the forced identities the filters alone would hide, so their rows can say so. */
export function addForcedIdentities(
  all: Worktree[],
  identities: readonly string[] | undefined,
  ancestorByIdentity: ReadonlyMap<string, Worktree>,
  rows: readonly Worktree[],
  filteredIdentities: ReadonlySet<string> | undefined
): ReadonlySet<string> {
  if (!identities || identities.length === 0 || !filteredIdentities) {
    return NO_FILTER_HIDDEN_IDENTITIES
  }
  // Rows arrive without bot-listed ones; ancestorByIdentity still holds them for lineage.
  const catalog = new Set<string>(rows.map(getWorktreeHostIdentity))
  const listed = new Set<string>(all.map(getWorktreeHostIdentity))
  const hidden = new Set<string>()
  for (const identity of identities) {
    const worktree =
      filteredIdentities.has(identity) || !catalog.has(identity)
        ? undefined
        : ancestorByIdentity.get(identity)
    if (!worktree || isWorktreeRetiredByRemoval(worktree)) {
      continue
    }
    hidden.add(identity)
    if (!listed.has(identity)) {
      listed.add(identity)
      all.push(worktree)
    }
  }
  return hidden.size > 0 ? hidden : NO_FILTER_HIDDEN_IDENTITIES
}
