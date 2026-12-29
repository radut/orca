import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { LayoutGrid } from 'lucide-react'
import { toast } from 'sonner'
import { RailPage, RailPageBody, RailPageScroll } from '@/components/rail-page/RailPage'
import { RailPageHeader } from '@/components/rail-page/RailPageHeader'
import { useRailPageEscape } from '@/components/rail-page/use-rail-page-escape'
import { useLiveDashboardSnapshot } from '@/components/dashboard/snapshot/useLiveDashboardSnapshot'
import { revealDashboardAgent } from '@/components/dashboard/navigation/reveal-dashboard-agent'
import {
  matchesDashboardCard,
  toggleDashboardFilter,
  type DashboardFilters
} from '@/components/dashboard/board/agent-board-filtering'
import { projectOptions } from '@/components/dashboard/board/agent-dashboard-filter-options'
import { useTranslate } from '@/i18n/use-translate'
import { appStoreActions } from '@/store/actions'
import type { DashboardBucket } from '../../../../shared/agent-status/presentation/dashboard-snapshot'
import { toComposedSearchQuery } from '../../../../shared/quick-open/quick-open-path-search'
import { AgentWallGrid } from './AgentWallGrid'
import { AgentWallToolbar, type AgentWallStateFilter } from './AgentWallToolbar'

const NO_PROJECTS: string[] = []

/** Every agent chat, local or on a paired host, as one summary tile, read from state the app already has. */
export default function AgentWallPage(): React.JSX.Element {
  const t = useTranslate()
  const close = appStoreActions.closeAgentWallPage
  useRailPageEscape(close)
  const snapshot = useLiveDashboardSnapshot()
  const [stateFilter, setStateFilter] = useState<AgentWallStateFilter>('all')
  const [projects, setProjects] = useState<string[]>(NO_PROJECTS)
  const [query, setQuery] = useState('')

  const filters = useMemo<DashboardFilters>(
    () => ({ projects, workspaceStatuses: [], reviewStates: [] }),
    [projects]
  )
  const matched = useMemo(() => {
    const searchQuery = toComposedSearchQuery(query.trim())
    return snapshot.cards.filter((card) => matchesDashboardCard(card, searchQuery, filters))
  }, [snapshot.cards, query, filters])
  const counts = useMemo(() => {
    const next: Record<DashboardBucket, number> = { attention: 0, working: 0, done: 0, idle: 0 }
    for (const card of matched) {
      next[card.bucket] += 1
    }
    return next
  }, [matched])
  const shown = useMemo(
    () => (stateFilter === 'all' ? matched : matched.filter((card) => card.bucket === stateFilter)),
    [matched, stateFilter]
  )
  const projectChoices = useMemo(
    () => projectOptions(snapshot.cards, snapshot.filterOptions?.projects),
    [snapshot.cards, snapshot.filterOptions?.projects]
  )

  // A ref keeps the open handler stable so memoized tiles skip re-rendering on every status change.
  const cardsRef = useRef(snapshot.cards)
  useLayoutEffect(() => {
    cardsRef.current = snapshot.cards
  }, [snapshot.cards])
  const handleOpen = useCallback(
    (paneKey: string) => {
      const card = cardsRef.current.find((candidate) => candidate.paneKey === paneKey)
      if (!card) {
        return
      }
      const opened = revealDashboardAgent({
        repoId: card.repoId,
        worktreeId: card.worktreeId,
        executionHostId: card.executionHostId,
        tabId: card.tabId,
        leafId: card.leafId
      })
      if (opened) {
        appStoreActions.acknowledgeAgents([paneKey], undefined, 'explicit')
      } else {
        toast.error(t('agentWall.openFailed', 'This chat could not be opened.'))
      }
    },
    [t]
  )

  // Once per visit, land on the first tile so arrows and Enter work at once; never pull focus out
  // of the toolbar or anywhere else the user already is.
  const scrollRef = useRef<HTMLDivElement>(null)
  const focusedOnOpen = useRef(false)
  const hasTiles = shown.length > 0
  useLayoutEffect(() => {
    const scroller = scrollRef.current
    if (!hasTiles || focusedOnOpen.current || !scroller) {
      return
    }
    focusedOnOpen.current = true
    const active = document.activeElement
    const page = scroller.closest('[data-rail-page]')
    if (!active || active === document.body || !page?.contains(active)) {
      scroller.querySelector<HTMLElement>('[data-agent-wall-tile]')?.focus({ preventScroll: true })
    }
  }, [hasTiles])

  const scope = `${stateFilter}\u0000${projects.join('\u0001')}\u0000${query.trim()}`
  return (
    <RailPage as="main">
      <RailPageHeader
        title={t('agentWall.title', 'Agent wall')}
        count={snapshot.cards.length}
        close={{
          label: t('agentWall.close', 'Close agent wall'),
          tooltip: t('agentWall.closeTooltip', 'Close · Esc'),
          onClose: close
        }}
      />
      <AgentWallToolbar
        stateFilter={stateFilter}
        onStateFilterChange={setStateFilter}
        counts={counts}
        total={matched.length}
        projects={projectChoices}
        selectedProjects={projects}
        onToggleProject={(id) => setProjects((current) => toggleDashboardFilter(current, id))}
        onClearProjects={() => setProjects(NO_PROJECTS)}
        query={query}
        onQueryChange={setQuery}
      />
      <RailPageBody>
        <RailPageScroll ref={scrollRef} className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto">
          {shown.length > 0 ? (
            <AgentWallGrid
              cards={shown}
              scope={scope}
              repoIconsByRepoId={snapshot.repoIconsByRepoId}
              onOpen={handleOpen}
            />
          ) : (
            <div className="flex flex-col items-center gap-2 px-6 py-16 text-center text-sm text-muted-foreground">
              <LayoutGrid className="size-6" aria-hidden />
              {snapshot.cards.length === 0
                ? t('agentWall.empty', 'No agents yet. Start one in any workspace to see it here.')
                : t('agentWall.noMatches', 'No agents match these filters.')}
            </div>
          )}
        </RailPageScroll>
      </RailPageBody>
    </RailPage>
  )
}
