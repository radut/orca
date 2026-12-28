import { prGroupOfPsLinkedPR } from '../../../../src/shared/sidebar-list/feed-facts/workspace-review-facts'
import type { WorkspaceStatusDefinition } from '../../../../src/shared/worktree/types'
import { getWorkspaceStatusGroupKey } from '../../../../src/shared/workspace/status/workspace-statuses'
import { getPlacedWorkspaceStatus } from '../../../../src/shared/workspace/status/workspace-status-placement'
import {
  getPRLaneKey,
  PR_GROUP_ORDER,
  type PRGroupKey
} from '../../../../src/shared/workspace-view/workspace-pr-groups'
import type { Translate } from '../../i18n/mobile-i18n'
import type { Worktree } from './workspace-list-types'
import { translateWorkspaceStatusLabel } from './workspace-status-label'

export type WorkspaceLane = { key: string; title: string; rows: Worktree[] }

function bucketRows(rows: readonly Worktree[], keyOf: (w: Worktree) => string) {
  const buckets = new Map<string, Worktree[]>()
  for (const w of rows) {
    const key = keyOf(w)
    const list = buckets.get(key)
    if (list) {
      list.push(w)
    } else {
      buckets.set(key, [w])
    }
  }
  return buckets
}

// Non-empty status lanes, in board column order; a nested row follows its shown root's lane.
export function workspaceStatusLanes(
  rows: readonly Worktree[],
  displayRootOf: (w: Worktree) => Worktree | undefined,
  statuses: readonly WorkspaceStatusDefinition[],
  t: Translate
): WorkspaceLane[] {
  const byStatus = bucketRows(rows, (w) => getPlacedWorkspaceStatus(w, displayRootOf(w), statuses))
  return statuses.flatMap((status) => {
    const items = byStatus.get(status.id)
    return items?.length
      ? [
          {
            key: getWorkspaceStatusGroupKey(status.id),
            title: translateWorkspaceStatusLabel(status, t),
            rows: items
          }
        ]
      : []
  })
}

// Non-empty PR lanes, in PR_GROUP_ORDER.
export function prStatusLanes(
  rows: readonly Worktree[],
  labels: Record<PRGroupKey, string>
): WorkspaceLane[] {
  const byGroup = bucketRows(rows, (w) => prGroupOfPsLinkedPR(w.linkedPR))
  return PR_GROUP_ORDER.flatMap((groupKey) => {
    const items = byGroup.get(groupKey)
    return items?.length
      ? [{ key: getPRLaneKey(groupKey), title: labels[groupKey], rows: items }]
      : []
  })
}
