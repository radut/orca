import {
  nameSearchMatches,
  type NameSearchQuery
} from '../../../../src/shared/palette-match/name-search-match'
import { isRepoHidden } from '../../../../src/shared/project/catalog/hidden-projects'
import type { SectionRepo } from './workspace-list-types'

/** Catalog projects without listed rows that the filters and search still admit, shown as empty sections. */
export function placeholderProjectRepos(
  repos: readonly SectionRepo[],
  representedRepoIds: ReadonlySet<string>,
  listedFilterIds: readonly string[],
  query: NameSearchQuery | null,
  /** Project groups the search matched by name; their projects are admitted too. The query is
   *  matched as given: the caller decides when to retry with typos. */
  matchedGroupIds: ReadonlySet<string> = new Set()
): SectionRepo[] {
  const candidates = repos.filter(
    (repo) =>
      !representedRepoIds.has(repo.id) &&
      !isRepoHidden(repo) &&
      (listedFilterIds.length === 0 || listedFilterIds.includes(repo.id))
  )
  return candidates.filter(
    (repo) =>
      !query ||
      nameSearchMatches(query, [repo.displayName]) ||
      (repo.projectGroupId != null && matchedGroupIds.has(repo.projectGroupId))
  )
}
