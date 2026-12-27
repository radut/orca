import {
  prepareNameSearchQuery,
  withNameSearchTypos,
  type NameSearchQuery
} from '../../../../src/shared/palette-match/name-search-match'
import { placeholderProjectRepos } from './placeholder-project-repos'
import type { ProjectGroupSearchScope } from './workspace-list-search'
import type { SectionRepo } from './workspace-list-types'
import { filterWorktreesWithTagger } from './workspace-row-filtering'

type RowSearchArgs = Parameters<typeof filterWorktreesWithTagger>

type WorkspaceListSearchResult = {
  found: ReturnType<typeof filterWorktreesWithTagger>
  placeholderRepos: SectionRepo[]
}

/** The list's rows and empty projects for the exact search, and for the same search with typos,
 *  which the caller uses only once the exact one lists nothing. */
export function searchWorkspaceList(args: {
  search: string
  worktrees: RowSearchArgs[0]
  filters: RowSearchArgs[1]
  repoHostIdByRepoId: RowSearchArgs[3]
  hiddenProjects: RowSearchArgs[4]
  childrenByParentIdentity: RowSearchArgs[5]
  workspaceStatuses: RowSearchArgs[7]
  repos: readonly SectionRepo[]
  listedFilterIds: readonly string[]
  groupSearch: ProjectGroupSearchScope
}): { exact: WorkspaceListSearchResult; withTypos: () => WorkspaceListSearchResult | null } {
  const searchRows = (query: NameSearchQuery | null) =>
    filterWorktreesWithTagger(
      args.worktrees,
      args.filters,
      query,
      args.repoHostIdByRepoId,
      args.hiddenProjects,
      args.childrenByParentIdentity,
      args.groupSearch.matchesRow,
      args.workspaceStatuses
    )
  const representedRepoIds = new Set(args.worktrees.map((w) => w.repoId))
  const placeholdersFor = (query: NameSearchQuery | null) =>
    placeholderProjectRepos(
      args.repos,
      representedRepoIds,
      args.listedFilterIds,
      query,
      args.groupSearch.matchedGroupIds
    )
  const searchWith = (query: NameSearchQuery | null): WorkspaceListSearchResult => ({
    found: searchRows(query),
    placeholderRepos: placeholdersFor(query)
  })
  const exactQuery = prepareNameSearchQuery(args.search)
  // A query typo recovery can't widen (too short, already typo-tolerant) keeps the exact result.
  const typoQuery = exactQuery && withNameSearchTypos(exactQuery)
  return {
    exact: searchWith(exactQuery),
    withTypos: () => (typoQuery ? searchWith(typoQuery) : null)
  }
}
