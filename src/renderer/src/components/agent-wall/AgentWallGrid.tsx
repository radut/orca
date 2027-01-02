import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { DashboardCard } from '../../../../shared/agent-status/presentation/dashboard-snapshot'
import type { RepoIcon } from '../../../../shared/repository/appearance/repo-icon'
import { dashboardCardDisplayState } from '../../../../shared/agent-status/presentation/dashboard-snapshot'
import {
  DashboardHostBadge,
  dashboardHostTooltipLabel
} from '@/components/dashboard/board/DashboardHostBadge'
import { formatStartedAgo } from '@/components/dashboard/board/AgentKanbanCard'
import { RepoIconGlyph } from '@/components/repo/repo-icon'
import { installWindowVisibilityInterval } from '@/lib/window-activity/window-visibility-interval'
import { useTranslate } from '@/i18n/use-translate'
import { AgentWallTile } from './AgentWallTile'
import { nextAgentWallOrder, type AgentWallHeldOrder } from './agent-wall-order'
import { moveAgentWallFocus } from './agent-wall-grid-keys'

function CardTile({
  card,
  repoIcon,
  now,
  tabStop,
  onOpen,
  onFocus
}: {
  card: DashboardCard
  repoIcon: RepoIcon | null
  now: number
  tabStop: boolean
  onOpen: (paneKey: string) => void
  onFocus: (paneKey: string) => void
}): React.JSX.Element {
  const t = useTranslate()
  const displayState = dashboardCardDisplayState(card)
  const place =
    card.conversationName !== undefined && card.worktreeName !== card.repoName
      ? `${card.worktreeName} · ${card.repoName}`
      : card.repoName
  // The badge's name is tooltip-only; spell the host out so screen readers hear it too.
  const host = dashboardHostTooltipLabel(card, t)
  const context = host ? `${place} · ${host}` : place
  return (
    <AgentWallTile
      id={card.paneKey}
      agentType={card.agentType}
      title={card.conversationName ?? card.worktreeName}
      context={context}
      state={card.bucket}
      dotState={displayState === 'idle' && card.dotState === 'done' ? 'done' : displayState}
      unread={card.unseen}
      ask={card.askSummary}
      message={card.lastAgentMessage ?? (card.task || undefined)}
      timeLabel={
        card.stateChangedAt > 0 ? formatStartedAgo(card.stateChangedAt, now, t) : undefined
      }
      footer={
        <>
          <span className="inline-flex size-4 shrink-0 items-center justify-center">
            <RepoIconGlyph repoIcon={repoIcon} className="size-3" iconClassName="size-3" />
          </span>
          <DashboardHostBadge
            hostKind={card.hostKind}
            executionHostId={card.executionHostId}
            hostLabel={card.hostLabel}
            className="size-4"
          />
        </>
      }
      tabStop={tabStop}
      onOpen={onOpen}
      onFocus={onFocus}
    />
  )
}

const MemoCardTile = memo(CardTile)

/** The tile grid. Order holds still while the pointer is over it or the keyboard is driving it. */
export function AgentWallGrid({
  cards,
  scope,
  repoIconsByRepoId,
  onOpen
}: {
  cards: readonly DashboardCard[]
  /** Changes when the user changes a filter, so the grid may re-sort while held. */
  scope: string
  repoIconsByRepoId: Record<string, RepoIcon | null> | undefined
  onOpen: (paneKey: string) => void
}): React.JSX.Element {
  const gridRef = useRef<HTMLDivElement>(null)
  const [pointerInside, setPointerInside] = useState(false)
  const [keyboardInside, setKeyboardInside] = useState(false)
  const [focusedKey, setFocusedKey] = useState<string | null>(null)
  const [held, setHeld] = useState<AgentWallHeldOrder>({ order: [], scope })
  // A focused tile that unmounts fires no blur; its loss releases the keyboard hold.
  const focusedGone = focusedKey !== null && !cards.some((card) => card.paneKey === focusedKey)
  const keyboardHold = keyboardInside && !focusedGone
  const order = useMemo(
    () => nextAgentWallOrder(cards, held, pointerInside || keyboardHold, scope),
    [cards, held, pointerInside, keyboardHold, scope]
  )
  useLayoutEffect(() => {
    if (order !== held.order || scope !== held.scope) {
      setHeld({ order, scope })
    }
  }, [held, order, scope])
  const cardsByKey = useMemo(() => new Map(cards.map((card) => [card.paneKey, card])), [cards])
  const tabStopKey = focusedKey && !focusedGone ? focusedKey : order[0]

  const [now, setNow] = useState(() => Date.now())
  useEffect(
    () => installWindowVisibilityInterval({ run: () => setNow(Date.now()), intervalMs: 30_000 }),
    []
  )
  const handleKeyDown = useCallback((event: React.KeyboardEvent<HTMLDivElement>) => {
    const grid = gridRef.current
    if (!grid) {
      return
    }
    setKeyboardInside(true)
    const moved = moveAgentWallFocus(grid, event)
    if (moved) {
      setFocusedKey(moved)
    }
  }, [])

  return (
    <div
      ref={gridRef}
      role="list"
      onPointerEnter={() => setPointerInside(true)}
      onPointerLeave={() => setPointerInside(false)}
      onKeyDown={handleKeyDown}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setKeyboardInside(false)
        }
      }}
      className="grid grid-cols-[repeat(auto-fill,minmax(16rem,1fr))] gap-3 px-(--rail-page-gutter) py-4"
    >
      {order.map((paneKey) => {
        const card = cardsByKey.get(paneKey)
        return card ? (
          <div key={paneKey} role="listitem" className="min-w-0">
            <MemoCardTile
              card={card}
              repoIcon={repoIconsByRepoId?.[card.repoId] ?? null}
              now={now}
              tabStop={paneKey === tabStopKey}
              onOpen={onOpen}
              onFocus={setFocusedKey}
            />
          </div>
        ) : null
      })}
    </div>
  )
}
