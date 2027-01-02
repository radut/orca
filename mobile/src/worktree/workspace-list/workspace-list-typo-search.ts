import {
  prepareNameSearchQuery,
  withNameSearchTypos,
  type NameSearchQuery
} from '../../../../src/shared/palette-match/name-search-match'
import { placeholderProjectRepos } from './placeholder-project-repos'
import type { ProjectGroupSearchScope } from './workspace-list-search'
import type { SectionRepo } from './workspace-list-types'
import { filterWorktreesWithTagger } from './workspace-row-filtering'
import { withoutUnlistedHostPlaceholders } from '../project-sections/projects-listed-elsewhere'

type RowSearchArgs = Parameters<typeof filterWorktreesWithTagger>

/** The list's rows and empty projects for a search: exact first, with typos only once rows, groups
 *  and the empty projects that would list all missed, so one part's typo matches never hide another
 *  part's exact ones. */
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
  /** Empty projects list only when grouped by project, and never one listed on an unlisted host. */
  listsPlaceholders: boolean
  unlistedHostIds: readonly string[] | undefined
  projectKeyOf: (repoId: string) => string
}): { found: ReturnType<typeof filterWorktreesWithTagger>; placeholderRepos: SectionRepo[] } {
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
  const exactQuery = prepareNameSearchQuery(args.search)
  const exact = {
    found: searchRows(exactQuery),
    placeholderRepos: placeholdersFor(exactQuery)
  }
  const typoQuery =
    exactQuery &&
    exact.found.rows.length === 0 &&
    args.groupSearch.matchedGroupIds.size === 0 &&
    !(
      args.listsPlaceholders &&
      withoutUnlistedHostPlaceholders(
        exact.placeholderRepos,
        [],
        (w) => w.repoId,
        args.unlistedHostIds,
        args.projectKeyOf
      ).length > 0
    )
      ? withNameSearchTypos(exactQuery)
      : null
  return typoQuery
    ? { found: searchRows(typoQuery), placeholderRepos: placeholdersFor(typoQuery) }
    : exact
}
