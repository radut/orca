import type { Worktree } from '../workspace-list/workspace-list-types'

type ProjectRootRow = Pick<
  Worktree,
  'displayName' | 'branch' | 'path' | 'repo' | 'isMainWorktree' | 'defaultBranch' | 'workspaceKind'
>

/** A repo's own checkout, by the host's default-branch fact; older hosts send only isMainWorktree. */
export function isProjectRootRow(row: ProjectRootRow): boolean {
  if (row.workspaceKind === 'folder-workspace') {
    return false
  }
  return row.defaultBranch ?? row.isMainWorktree === true
}

function lastPathSegment(path: string): string {
  const normalized = path.replace(/\\/g, '/').replace(/\/+$/, '')
  return normalized.slice(normalized.lastIndexOf('/') + 1)
}

/** A project root still named after its branch or folder shows its project, as the desktop's header does. */
export function getProjectRootRowTitle(row: ProjectRootRow): string | null {
  const repo = row.repo.trim()
  if (!repo || !isProjectRootRow(row)) {
    return null
  }
  const name = row.displayName?.trim() ?? ''
  const branch = row.branch.replace(/^refs\/heads\//, '').trim()
  return name === '' || name === branch || name === lastPathSegment(row.path) ? repo : null
}
