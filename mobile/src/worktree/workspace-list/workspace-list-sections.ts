import { orderMainWorktreeFirst } from '../../../../src/shared/sidebar-list/sections/section-order'
import { withFolderWorkspacesLast } from './folder-workspace-lane-order'
import { searchWorkspaceList } from './workspace-list-typo-search'
import {
  buildWorktreeOccurrencePlan,
  type WorktreeOccurrenceSection
} from '../../../../src/shared/sidebar-list/lineage/worktree-occurrence-plan'
import type { WorkspaceStatusDefinition } from '../../../../src/shared/worktree/types'
import { withDefaultWorkspaceStatuses } from '../../../../src/shared/workspace/status/workspace-statuses'
import { DEFAULT_WORKSPACE_STATUSES } from '../../../../src/shared/workspace/status/workspace-status-defaults'
import {
  getMobileOccurrenceRows,
  getMobileWorkspaceLineageChildren
} from '../agent-lineage/mobile-workspace-lineage'
import type { FilterState, Section, SectionRepo, Worktree } from './workspace-list-types'
import type {
  WorkspaceGroupBy,
  WorkspaceSortBy
} from '../../../../src/shared/workspace-view/workspace-view-options'
import { hostSortsByStamps, sortWorktrees } from './workspace-list-ordering'
import { getWorktreeRowIdentity } from '../row-presentation/worktree-host-row-identity'
import { NO_WORKTREE_HOST_CONTEXT } from '../row-presentation/worktree-host-context-labels'
import type { WorktreeHostContextOf } from '../row-presentation/worktree-host-context-labels'
import {
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '../../../../src/shared/execution-host/execution-host'
import {
  buildProjectGroupingIndex,
  buildProjectSections,
  getProjectGroupingForRepo,
  type ProjectSectionModel
} from '../../../../src/shared/sidebar-list/sections/project-section-grouping'
import type { ProjectOrderBy } from '../../../../src/shared/ui-chrome/ui-chrome-types'
import type { Translate } from '../../i18n/mobile-i18n'
import {
  indexHiddenProjects,
  withoutHiddenFilterRepoIds
} from '../../../../src/shared/project/catalog/hidden-projects'
import { phoneHiddenRowChecks } from './workspace-row-filtering'
import { hiddenMainCheckouts } from './hidden-main-checkouts'
import { buildSectionRepoMap } from './section-repo-map'
import { withoutUnlistedHostPlaceholders } from '../project-sections/projects-listed-elsewhere'
import { prStatusLanes, workspaceStatusLanes } from './workspace-status-lanes'
import { keepHiddenRowsBelowFolders } from '../../../../src/shared/sidebar-list/folders/folder-workspace-occurrences'
import type { ProjectGroup } from '../../../../src/shared/project/groups/project-group-types'
import {
  placeInProjectGroupTree,
  planProjectGroupTree,
  bindGroupFolderRows,
  type GroupTreePlacement
} from '../project-sections/project-group-tree-sections'
import { buildProjectGroupSearchScope, EMPTY_COLLAPSED_GROUPS } from './workspace-list-search'

export type ProjectSectionCatalog = {
  /** Catalog repos of the hosts the list shows; each without rows gets an empty section. */
  repos: readonly SectionRepo[]
  /** Null until the desktop's catalog answers; rows then group by repo, as the desktop's would. */
  grouping: ProjectSectionModel | null
  /** The desktop's project groups on the shown hosts; projects nest under them as in its sidebar. */
  projectGroups: readonly ProjectGroup[]
  /** Manual header rank; undefined keeps first-row order. */
  repoOrder: ReadonlyMap<string, number> | undefined
  projectOrderBy: ProjectOrderBy
  /** Servers whose rows list under the phone's own pairing; a project only they carry opens no empty section. */
  unlistedHostIds?: readonly string[]
}

export const NO_PROJECT_SECTION_CATALOG: ProjectSectionCatalog = {
  repos: [],
  grouping: null,
  projectGroups: [],
  repoOrder: undefined,
  projectOrderBy: 'manual'
}

// A section before lineage expansion: host rows only, no per-row view yet.
type PlannedSection = Omit<Section, 'data'> & { data: Worktree[] }

function makeSection(
  key: string,
  title: string,
  data: readonly Worktree[],
  decoration: { icon?: 'pin'; repo?: SectionRepo } = {}
): PlannedSection {
  return {
    key,
    title,
    ...(decoration.icon ? { icon: decoration.icon } : {}),
    ...(decoration.repo ? { repo: decoration.repo } : {}),
    data: [...data]
  }
}

export function isWorktreePinned(w: Worktree, localPins: Set<string>): boolean {
  return w.isPinned || localPins.has(w.worktreeId)
}

/** One search pass over the list, exact or with typo recovery. */
export type MobileWorkspaceSearchPass = { text: string; typos: boolean }

export function buildMobileWorkspacePlan(
  t: Translate,
  worktrees: Worktree[],
  sortMode: WorkspaceSortBy,
  filters: FilterState,
  /** A pass is searched as given: its caller decides on typo recovery. */
  search: string | MobileWorkspaceSearchPass,
  groupMode: WorkspaceGroupBy,
  pinnedIds: Set<string>,
  projectCatalog: ProjectSectionCatalog = NO_PROJECT_SECTION_CATALOG,
  workspaceStatuses: readonly WorkspaceStatusDefinition[] = DEFAULT_WORKSPACE_STATUSES,
  _collapsedGroups: ReadonlySet<string> = new Set(),
  showPinnedInGroups = false,
  repoHostIdByRepoId: ReadonlyMap<string, ExecutionHostId> = new Map(),
  lineageStores?: Parameters<typeof getMobileWorkspaceLineageChildren>[1]
) {
  const groupLabels = {
    pinned: t('worktree.workspaceListSections.pinned', 'Pinned'),
    all: t('worktree.workspaceListSections.all', 'All'),
    done: t('worktree.workspaceListSections.done', 'Done'),
    'in-review': t('worktree.workspaceListSections.inReview', 'In review'),
    'in-progress': t('worktree.workspaceListSections.inProgress', 'In progress'),
    closed: t('worktree.workspaceListSections.closed', 'Closed')
  }
  const searchText = typeof search === 'string' ? search : search.text
  const query = searchText.trim().toLowerCase()
  const scopeGroups = groupMode === 'repo' ? projectCatalog.projectGroups : []
  const groupSearch = buildProjectGroupSearchScope(scopeGroups, projectCatalog.repos, query)
  const hiddenProjects = indexHiddenProjects(projectCatalog.repos, LOCAL_EXECUTION_HOST_ID)
  const listedFilterIds = withoutHiddenFilterRepoIds(filters.filterRepoIds, hiddenProjects)
  const childrenByParentIdentity = getMobileWorkspaceLineageChildren(
    worktrees,
    lineageStores,
    listedFilterIds
  )
  const repoMap = buildSectionRepoMap(projectCatalog.repos, worktrees, t)
  const projectIndex = buildProjectGroupingIndex(projectCatalog.grouping ?? undefined)
  const searched = searchWorkspaceList({
    search: searchText,
    worktrees,
    filters,
    repoHostIdByRepoId,
    hiddenProjects,
    childrenByParentIdentity,
    workspaceStatuses: withDefaultWorkspaceStatuses(workspaceStatuses),
    repos: projectCatalog.repos,
    listedFilterIds,
    groupSearch
  })
  const planWith = ({
    found: { rows: filtered, tagFilterHidden },
    placeholderRepos
  }: typeof searched.exact) => {
    const hiddenRows = phoneHiddenRowChecks(repoHostIdByRepoId, hiddenProjects)
    const sorted = sortWorktrees(filtered, sortMode, Date.now(), hostSortsByStamps(worktrees))
    const visibleRows = hiddenProjects.any
      ? keepHiddenRowsBelowFolders({
          rows: sorted,
          folderRows: filtered.filter((w) => w.workspaceKind === 'folder-workspace'),
          childrenByParentIdentity,
          identityOf: getWorktreeRowIdentity,
          ...hiddenRows
        })
      : sorted
    let groupTreePlacements = new Map<string, GroupTreePlacement>()
    const occurrencePlan = buildWorktreeOccurrencePlan({
      rows: visibleRows,
      childrenByParentIdentity,
      identityOf: getWorktreeRowIdentity,
      isPinned: (worktree) => isWorktreePinned(worktree, pinnedIds),
      duplicatePinned: showPinnedInGroups,
      owningSectionOf: (worktree) =>
        getProjectGroupingForRepo(worktree.repoId, repoMap, projectIndex),
      projectIdOf: (worktree) => worktree.repoId,
      sectionsOf: ({ pinned, natural: canonicalGroupWorktrees, displayRootByIdentity }) => {
        const sections: PlannedSection[] = []
        if (pinned.length > 0) {
          sections.push(makeSection('pinned', groupLabels.pinned, pinned, { icon: 'pin' }))
        }
        if (groupMode === 'none') {
          if (canonicalGroupWorktrees.length > 0) {
            sections.push(
              makeSection('all', groupLabels.all, withFolderWorkspacesLast(canonicalGroupWorktrees))
            )
          }
        } else if (groupMode === 'repo') {
          const folderLane = bindGroupFolderRows(
            canonicalGroupWorktrees,
            projectCatalog.projectGroups,
            (w) => displayRootByIdentity.get(getWorktreeRowIdentity(w)) ?? w,
            childrenByParentIdentity,
            hiddenRows.isHidden
          )
          const placeholderRepoIds = withoutUnlistedHostPlaceholders(
            placeholderRepos,
            folderLane.projectRows,
            (w) => folderLane.groupingRootOf(w).repoId,
            projectCatalog.unlistedHostIds,
            (repoId) => getProjectGroupingForRepo(repoId, repoMap, projectIndex).key
          ).map((repo) => repo.id)
          const projectSections = buildProjectSections({
            items: folderLane.projectRows,
            repoIdOf: (w) => w.repoId,
            displayRepoIdOf: (w) => folderLane.groupingRootOf(w).repoId,
            repoMap,
            projectIndex,
            placeholderRepoIds,
            repoOrder: projectCatalog.repoOrder,
            projectOrderBy: projectCatalog.projectOrderBy,
            activityOnlyItems: hiddenMainCheckouts(worktrees, filtered, filters, repoHostIdByRepoId)
          })
          const projectSection = ([
            key,
            { label, items, repo }
          ]: (typeof projectSections)[number]) => {
            const shown = items.filter((w) => !folderLane.bound.has(w))
            return {
              ...makeSection(key, label, orderMainWorktreeFirst(shown, sortMode), { repo }),
              ...(shown.length < items.length ? { count: items.length } : {})
            }
          }
          const tree = planProjectGroupTree({
            entries: projectSections,
            catalog: projectCatalog,
            folderRowsByGroupId: folderLane.folderRowsByGroupId,
            narrowed: query.length > 0 || listedFilterIds.length > 0,
            projectSection,
            groupSection: (key, title, rows) =>
              makeSection(key, title, withFolderWorkspacesLast(rows))
          })
          groupTreePlacements = tree.placements
          sections.push(...tree.sections)
        } else if (groupMode === 'workspace-status' || groupMode === 'pr-status') {
          const lanes =
            groupMode === 'workspace-status'
              ? workspaceStatusLanes(
                  canonicalGroupWorktrees,
                  (w) => displayRootByIdentity.get(getWorktreeRowIdentity(w)),
                  withDefaultWorkspaceStatuses(workspaceStatuses),
                  t
                )
              : prStatusLanes(canonicalGroupWorktrees, groupLabels)
          for (const lane of lanes) {
            sections.push(makeSection(lane.key, lane.title, withFolderWorkspacesLast(lane.rows)))
          }
        }
        return sections.map((section): PlannedSection & WorktreeOccurrenceSection<Worktree> => ({
          ...section,
          items: section.data,
          placement: section.key === 'pinned' ? 'pinned' : 'natural'
        }))
      }
    })
    return {
      occurrencePlan,
      render: (
        collapsed: ReadonlySet<string>,
        hostContextOf: WorktreeHostContextOf = NO_WORKTREE_HOST_CONTEXT
      ): Section[] => {
        // Search expands collapsed project groups and lineage trees so matching items remain visible.
        const eff = query ? EMPTY_COLLAPSED_GROUPS : collapsed
        return occurrencePlan.sections.flatMap(({ items: _i, placement: _p, ...section }) => {
          const data = getMobileOccurrenceRows(occurrencePlan, section.key, eff, hostContextOf)
          const listed = placeInProjectGroupTree(
            { ...section, data: tagFilterHidden(data) },
            groupTreePlacements.get(section.key),
            eff
          )
          return listed ? [listed] : []
        })
      }
    }
  }
  if (typeof search !== 'string') {
    return planWith(search.typos ? (searched.withTypos() ?? searched.exact) : searched.exact)
  }
  const exactPlan = planWith(searched.exact)
  // Typo recovery only once the exact search lists nothing: rows, groups and empty projects as drawn.
  const typoPass = exactPlan.render(EMPTY_COLLAPSED_GROUPS).length > 0 ? null : searched.withTypos()
  return typoPass ? planWith(typoPass) : exactPlan
}

export function buildSections(...args: Parameters<typeof buildMobileWorkspacePlan>): Section[] {
  return buildMobileWorkspacePlan(...args).render(args[9] ?? new Set())
}
