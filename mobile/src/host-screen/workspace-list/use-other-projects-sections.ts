import { useMemo } from 'react'
import { useNow } from '../../hooks/use-now'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import {
  withOtherProjectsFoldDefault,
  withOtherProjectsSection
} from '../../worktree/workspace-list/other-projects-section'
import type { Section } from '../../worktree/workspace-list/workspace-list-types'
import type { HostScreenState } from '../use-host-screen-state'

type ListedSections = { sections: Section[]; rawSections: Section[] }
type OtherProjectsState = Pick<HostScreenState, 'search'> & {
  view: Pick<HostScreenState['view'], 'groupBy' | 'collapsedGroups'>
}

// Activity ages over a day, so a coarse clock is enough.
const IDLE_CHECK_MS = 10 * 60_000

export function useHostCollapsedGroups(state: OtherProjectsState): Set<string> {
  const stored = state.view.collapsedGroups
  return useMemo(() => withOtherProjectsFoldDefault(stored), [stored])
}

/** Outside project grouping, idle project roots fold into "Other projects" at the end of the list. */
export function useOtherProjectsSections<T extends ListedSections>(
  base: T,
  state: OtherProjectsState,
  collapsedGroups: ReadonlySet<string>
): T {
  const t = useMobileTranslation()
  const { groupBy } = state.view
  const searching = state.search.trim() !== ''
  // Project headers already name these rows, and a search lists every match where it is.
  const active = groupBy !== 'repo' && !searching
  const now = useNow(IDLE_CHECK_MS, active)
  return useMemo(() => {
    if (!active) {
      return base
    }
    const title = t('worktree.workspaceListSections.otherProjects', 'Other projects')
    const rawSections = withOtherProjectsSection(base.rawSections, title, now)
    const sections = rawSections.map((section) =>
      collapsedGroups.has(section.collapseKey ?? section.key) ? { ...section, data: [] } : section
    )
    return { ...base, sections, rawSections }
  }, [base, active, now, collapsedGroups, t])
}
