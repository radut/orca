import { isProjectRootRow } from '../row-presentation/project-root-row-title'
import type { Section, WorkspaceListItem } from './workspace-list-types'

export const OTHER_PROJECTS_SECTION_KEY = 'other-projects'
const RECENT_ACTIVITY_MS = 24 * 60 * 60 * 1000

/** A project root nobody works in: no agents, terminals, unread output or activity in the last day. */
export function isIdleProjectRoot({ row, view }: WorkspaceListItem, now: number): boolean {
  if (!isProjectRootRow(row) || view.botWorkspace || view.filterHidden) {
    return false
  }
  // Lineage rows stay with their family.
  if ((view.lineageDepth ?? 0) > 0 || (view.lineageChildCount ?? 0) > 0) {
    return false
  }
  if ((row.agents?.length ?? 0) > 0 || row.liveTerminalCount > 0) {
    return false
  }
  if (row.unread || row.isActive || row.isPinned || row.removing) {
    return false
  }
  const lastActive = Math.max(row.lastActivityAt ?? 0, row.lastOutputAt ?? 0)
  return now - lastActive > RECENT_ACTIVITY_MS
}

/** The section starts folded: a stored key means the owner opened it. */
export function withOtherProjectsFoldDefault(stored: readonly string[]): Set<string> {
  const collapsed = new Set(stored)
  if (!collapsed.delete(OTHER_PROJECTS_SECTION_KEY)) {
    collapsed.add(OTHER_PROJECTS_SECTION_KEY)
  }
  return collapsed
}

/** Moves idle project roots out of a flat or lane list into one section at its end. */
export function withOtherProjectsSection(
  sections: readonly Section[],
  title: string,
  now: number
): Section[] {
  const others: WorkspaceListItem[] = []
  const kept = sections.flatMap((section): Section[] => {
    if (section.key === 'pinned') {
      return [section]
    }
    const data = section.data.filter((item) => {
      if (!isIdleProjectRoot(item, now)) {
        return true
      }
      others.push(item)
      return false
    })
    if (data.length === section.data.length) {
      return [section]
    }
    return data.length > 0 ? [{ ...section, data }] : []
  })
  if (others.length === 0) {
    return [...sections]
  }
  const sorted = [...others].sort((a, b) => a.row.repo.localeCompare(b.row.repo))
  return [...kept, { key: OTHER_PROJECTS_SECTION_KEY, title, data: sorted }]
}
