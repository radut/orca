import type { ExecutionHostId } from '../../../../src/shared/execution-host/execution-host'
import {
  nameSearchMatches,
  prepareNameSearchQuery,
  WORKSPACE_NAME_SEARCH_PAIRS,
  withNameSearchTypos,
  type NameSearchQuery
} from '../../../../src/shared/palette-match/name-search-match'
import {
  createFolderParentListing,
  NO_HIDDEN_PROJECTS,
  type HiddenProjectRowRef,
  type HiddenProjects
} from '../../../../src/shared/project/catalog/hidden-projects'
import {
  filterWorkspaceRows,
  partitionWorkspaceRowsByFilters,
  getWorkspaceStatusOnHost,
  type WorkspaceRowFactReader
} from '../../../../src/shared/workspace-view/workspace-row-filters'
import type { FilterState, WorkspaceListItem, Worktree } from './workspace-list-types'
import type { WorkspaceStatusDefinition } from '../../../../src/shared/worktree/types'
import { DEFAULT_WORKSPACE_STATUSES } from '../../../../src/shared/workspace/status/workspace-status-defaults'
import { resolveWorktreeHostId } from '../row-presentation/worktree-host-context-labels'
import { withFilteredOutAncestors } from './workspace-lineage-ancestors'
import { getWorktreeRowIdentity } from '../row-presentation/worktree-host-row-identity'
import { shortBranchName } from '../row-presentation/worktree-display-name'

// Idle prompts have no recent output; live terminals or unread output still count as active.
export function isWorktreeActive(
  w: Pick<Worktree, 'hasHostSidebarActivity' | 'status' | 'liveTerminalCount'> & {
    unread?: boolean
  }
): boolean {
  return w.hasHostSidebarActivity !== undefined
    ? w.hasHostSidebarActivity
    : Boolean(w.unread) || (w.status ? w.status !== 'inactive' : w.liveTerminalCount > 0)
}

// Older hosts omit the main-worktree flag; use the legacy branch heuristic.
function guessDefaultBranchWorkspace(w: Worktree): boolean {
  if (w.isMainWorktree !== undefined) {
    return w.isMainWorktree && w.branch.trim() !== ''
  }
  const branch = w.branch.replace(/^refs\/heads\//, '')
  return branch === 'main' || branch === 'master'
}

/** The shared hidden-project checks for the host the phone resolves for each row; unknown hosts
 * fall to the shared check's own rule. */
export function phoneHiddenRowChecks(
  repoHostIdByRepoId: ReadonlyMap<string, ExecutionHostId>,
  hiddenProjects: HiddenProjects
): {
  isHidden: (w: Worktree) => boolean
  isShownDefaultBranch: (w: Worktree) => boolean
  isFolderProjectAnchor?: (w: Worktree) => boolean
} {
  const rowRef = (w: Worktree): HiddenProjectRowRef => ({
    repoId: w.repoId,
    hostId: w.hostId ?? repoHostIdByRepoId.get(w.repoId)
  })
  const { isFolderProjectAnchor } = hiddenProjects
  const isHidden = (w: Worktree) => hiddenProjects.isRowHidden(rowRef(w))
  return {
    isHidden,
    isShownDefaultBranch: (w) => isDefaultBranchRow(w) && !isHidden(w),
    ...(isFolderProjectAnchor
      ? { isFolderProjectAnchor: (w: Worktree) => isFolderProjectAnchor(rowRef(w)) }
      : {})
  }
}

function hiddenWorkspacePredicate(
  worktrees: readonly Worktree[],
  repoHostIdByRepoId: ReadonlyMap<string, ExecutionHostId>,
  hiddenProjects: HiddenProjects,
  childrenByParentIdentity: ReadonlyMap<string, readonly Worktree[]> | undefined
): (w: Worktree) => boolean {
  if (!hiddenProjects.any) {
    return () => false
  }
  const { isHidden, isFolderProjectAnchor } = phoneHiddenRowChecks(
    repoHostIdByRepoId,
    hiddenProjects
  )
  if (!childrenByParentIdentity?.size) {
    return isHidden
  }
  const parentByChild = new Map<string, string>()
  for (const [parent, children] of childrenByParentIdentity) {
    for (const child of children) {
      parentByChild.set(getWorktreeRowIdentity(child), parent)
    }
  }
  const isListedByFolderParent = createFolderParentListing(
    (id) => parentByChild.get(id),
    isFolderProjectAnchor
      ? new Set(worktrees.filter(isFolderProjectAnchor).map(getWorktreeRowIdentity))
      : undefined
  )
  return (w) => isHidden(w) && !isListedByFolderParent(getWorktreeRowIdentity(w))
}

function isDefaultBranchRow(w: Worktree): boolean {
  return w.defaultBranch ?? guessDefaultBranchWorkspace(w)
}

function phoneRowFacts(
  worktrees: readonly Worktree[],
  repoHostIdByRepoId: ReadonlyMap<string, ExecutionHostId>,
  hiddenProjects: HiddenProjects,
  childrenByParentIdentity: ReadonlyMap<string, readonly Worktree[]> | undefined,
  statuses: readonly WorkspaceStatusDefinition[]
): WorkspaceRowFactReader<Worktree> {
  return {
    isArchived: (w) => w.isArchived === true,
    isInHiddenProject: hiddenWorkspacePredicate(
      worktrees,
      repoHostIdByRepoId,
      hiddenProjects,
      childrenByParentIdentity
    ),
    isProjectHidden: hiddenProjects.isProjectHidden,
    isFolderWorkspace: (w) => w.workspaceKind === 'folder-workspace',
    repoId: (w) => w.repoId,
    hostId: (w) => resolveWorktreeHostId(w, repoHostIdByRepoId),
    isOtherClient: (w) => w.desktopOtherClient === true,
    isDefaultBranch: isDefaultBranchRow,
    isAutomationCreated: (w) => w.automationCreated === true,
    isCliCreated: (w) => w.cliCreated === true,
    isDetachedHead: (w) => w.detachedHead === true,
    // Why the guess: #8873's exemption must fail open on hosts that predate isMainWorktree.
    isMainWorktree: (w) => w.isMainWorktree ?? guessDefaultBranchWorkspace(w),
    isSleeping: (w) => !isWorktreeActive(w),
    workspaceStatus: (w) =>
      getWorkspaceStatusOnHost(w, resolveWorktreeHostId(w, repoHostIdByRepoId), statuses)
  }
}

export type SearchFilteredWorktrees = {
  rows: Worktree[]
  /** Search matches only the filters hide; listed anyway and tagged Hidden, as desktop Cmd+J does. */
  filterHiddenIdentities: ReadonlySet<string>
}

const NO_FILTER_HIDDEN: ReadonlySet<string> = new Set()

function matchesSearch(w: Worktree, q: NameSearchQuery): boolean {
  return nameSearchMatches(
    q,
    [w.displayName, shortBranchName(w.branch), w.repo],
    WORKSPACE_NAME_SEARCH_PAIRS
  )
}

/** Text matches, plus a project-group match and the rows nested under one, among the listed rows. */
function listedSearchMatcher(
  listed: readonly Worktree[],
  q: NameSearchQuery,
  extraSearchMatch: ((worktree: Worktree) => boolean) | undefined,
  childrenByParentIdentity: ReadonlyMap<string, readonly Worktree[]> | undefined
): (w: Worktree) => boolean {
  let extraDescendants: Set<string> | undefined
  if (extraSearchMatch && childrenByParentIdentity?.size) {
    extraDescendants = new Set<string>()
    const queue = listed.filter(extraSearchMatch).map(getWorktreeRowIdentity)
    while (queue.length > 0) {
      for (const child of childrenByParentIdentity.get(queue.pop()!) ?? []) {
        const id = getWorktreeRowIdentity(child)
        if (!extraDescendants.has(id)) {
          extraDescendants.add(id)
          queue.push(id)
        }
      }
    }
  }
  return (w) =>
    matchesSearch(w, q) ||
    extraSearchMatch?.(w) === true ||
    extraDescendants?.has(getWorktreeRowIdentity(w)) === true
}

export function filterWorktreesForSearch(
  worktrees: Worktree[],
  filters: FilterState,
  /** A prepared query filters with it alone; text also retries with typos when nothing matched. */
  search: string | NameSearchQuery | null,
  repoHostIdByRepoId: ReadonlyMap<string, ExecutionHostId> = new Map(),
  hiddenProjects: HiddenProjects = NO_HIDDEN_PROJECTS,
  /** The list's nesting; a hidden project's row under a folder workspace stays listed. */
  childrenByParentIdentity?: ReadonlyMap<string, readonly Worktree[]>,
  extraSearchMatch?: (worktree: Worktree) => boolean,
  /** The board columns a row's status resolves against. */
  workspaceStatuses: readonly WorkspaceStatusDefinition[] = DEFAULT_WORKSPACE_STATUSES
): SearchFilteredWorktrees {
  const facts = phoneRowFacts(
    worktrees,
    repoHostIdByRepoId,
    hiddenProjects,
    childrenByParentIdentity,
    workspaceStatuses
  )
  const q = typeof search === 'string' ? prepareNameSearchQuery(search) : search
  if (!q) {
    return {
      rows: withFilteredOutAncestors(
        filterWorkspaceRows(worktrees, filters, facts),
        worktrees,
        childrenByParentIdentity,
        (w) => !facts.isInHiddenProject(w)
      ),
      filterHiddenIdentities: NO_FILTER_HIDDEN
    }
  }
  const { visible, hiddenByFilters } = partitionWorkspaceRowsByFilters(worktrees, filters, facts)
  const matchesOf = (query: NameSearchQuery) => ({
    visibleMatches: visible.filter(
      listedSearchMatcher(visible, query, extraSearchMatch, childrenByParentIdentity)
    ),
    // A filter-hidden row is listed for its own text only, not for a matching group's name.
    hiddenMatches: hiddenByFilters.filter((w) => matchesSearch(w, query))
  })
  let matched = matchesOf(q)
  // Typos only when no row matched exactly, as the desktop palette does; a prepared query is the caller's.
  const typoQuery =
    typeof search === 'string' && matched.visibleMatches.length + matched.hiddenMatches.length === 0
      ? withNameSearchTypos(q)
      : null
  if (typoQuery) {
    matched = matchesOf(typoQuery)
  }
  const { visibleMatches, hiddenMatches } = matched
  if (hiddenMatches.length === 0) {
    return { rows: visibleMatches, filterHiddenIdentities: NO_FILTER_HIDDEN }
  }
  const listed = new Set([...visibleMatches, ...hiddenMatches])
  return {
    rows: worktrees.filter((w) => listed.has(w)),
    filterHiddenIdentities: new Set(hiddenMatches.map(getWorktreeRowIdentity))
  }
}

export function filterWorktrees(...args: Parameters<typeof filterWorktreesForSearch>): Worktree[] {
  return filterWorktreesForSearch(...args).rows
}

/** Tags the listed rows the filters hide (see filterWorktreesForSearch). */
export function withFilterHiddenTags<Item extends WorkspaceListItem>(
  items: Item[],
  filterHiddenIdentities: ReadonlySet<string>
): Item[] {
  if (filterHiddenIdentities.size === 0) {
    return items
  }
  return items.map((item) =>
    filterHiddenIdentities.has(getWorktreeRowIdentity(item.row))
      ? { ...item, view: { ...item.view, filterHidden: true } }
      : item
  )
}

/** Search-filtered rows with a tagger for the rows only search kept listed. */
export function filterWorktreesWithTagger(...args: Parameters<typeof filterWorktreesForSearch>): {
  rows: Worktree[]
  tagFilterHidden: <Item extends WorkspaceListItem>(items: Item[]) => Item[]
} {
  const { rows, filterHiddenIdentities } = filterWorktreesForSearch(...args)
  return { rows, tagFilterHidden: (items) => withFilterHiddenTags(items, filterHiddenIdentities) }
}
