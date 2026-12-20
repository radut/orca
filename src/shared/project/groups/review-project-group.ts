import type { ProjectGroup } from './project-group-types'

export const REVIEW_PROJECT_GROUP_NAME = 'Reviews'
export const REVIEW_CLONES_DIR = '.orca-reviews'

function pathSegments(path: string): string[] {
  return path.split(/[\\/]+/).filter(Boolean)
}

/** The group orchestration files review clones under: next to a worktree or repo, or in the transfer folder. */
export function isReviewProjectGroup(
  group: Pick<ProjectGroup, 'name' | 'parentPath' | 'parentGroupId'>
): boolean {
  if (group.name !== REVIEW_PROJECT_GROUP_NAME || group.parentGroupId || !group.parentPath) {
    return false
  }
  const [dir, parent] = pathSegments(group.parentPath).toReversed()
  return dir === REVIEW_CLONES_DIR || (dir === 'reviews' && parent === 'worker-transfers')
}
