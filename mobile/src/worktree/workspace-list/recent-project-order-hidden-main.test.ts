import { expect, it } from 'vitest'
import type { Repo } from '../../../../src/shared/repository/repo-types'
import { buildMobileProjectSectionCatalog } from '../../../../src/shared/sidebar-list/catalog/mobile-project-sections-contract'
import { ProjectSectionCatalogSchema } from '../../../../src/shared/sidebar-list/catalog/project-section-catalog-schema'
import { NO_WORKSPACE_ROW_FILTERS } from '../../../../src/shared/workspace-view/workspace-row-filters'
import { buildProjectSectionCatalog } from '../project-sections/project-section-catalog'
import { buildSections } from './workspace-list-sections'
import type { Worktree } from './workspace-list-types'

const repo = (id: string): Repo => ({
  id,
  displayName: id,
  path: `/src/${id}`,
  badgeColor: '#000000',
  addedAt: 0
})

const row = (
  worktreeId: string,
  repoId: string,
  lastActivityAt: number,
  main = false
): Worktree => ({
  worktreeId,
  repoId,
  repo: repoId,
  branch: main ? 'main' : worktreeId,
  displayName: worktreeId,
  path: `/wt/${worktreeId}`,
  liveTerminalCount: 0,
  hasAttachedPty: false,
  unread: false,
  isPinned: false,
  linkedPR: null,
  isMainWorktree: main,
  lastActivityAt
})

it('ranks a project by its hidden default-branch checkout under Recent, as the desktop does', () => {
  const served = ProjectSectionCatalogSchema.parse(
    buildMobileProjectSectionCatalog(
      [repo('alpha'), repo('home'), repo('orca')],
      { projects: [], setups: [] },
      'recent'
    )
  )
  const sections = buildSections({
    t: (_key, fallback) => fallback,
    worktrees: [
      row('orca-main', 'orca', 3000, true),
      row('orca-feature', 'orca', 10),
      row('alpha-feature', 'alpha', 2000),
      row('home-feature', 'home', 1000)
    ],
    sortMode: 'recent',
    filters: { ...NO_WORKSPACE_ROW_FILTERS, hideDefaultBranchWorkspace: true },
    search: '',
    groupMode: 'repo',
    pinnedIds: new Set(),
    projectCatalog: buildProjectSectionCatalog(served, [], [], null, null)
  })
  expect(sections.map((section) => section.repo?.id)).toEqual(['orca', 'alpha', 'home'])
})
