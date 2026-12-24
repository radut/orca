import { memo } from 'react'
import { AgentTypeIcon } from '@/components/agent/icons/agent-type-icon'
import { AgentQuestionIcon } from '@/components/agent/status/AgentQuestionIcon'
import { AgentStateDot, type AgentDotState } from '@/components/agent/status/AgentStateDot'
import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import type { AgentType } from '../../../../shared/agent-status/contracts/agent-status-types'

export type AgentWallTileState = 'attention' | 'working' | 'done' | 'idle' | 'failed'

/** Plain props only, so any surface (the wall, a flow's steps) can draw an agent summary. */
export type AgentWallTileProps = {
  /** Stable id, written to `data-agent-wall-tile` for keyboard navigation. */
  id: string
  agentType: AgentType | null | undefined
  title: string
  /** Workspace and project, already joined. */
  context?: string
  state: AgentWallTileState
  /** Overrides the state's own label, e.g. a flow step's "Skipped". */
  stateLabel?: string
  /** Precise glyph state; defaults to one derived from `state`. */
  dotState?: AgentDotState
  /** Bold title and a filled dot for a change the user has not looked at. */
  unread?: boolean
  /** What the agent is asking; shown instead of `message` when present. */
  ask?: string
  /** The last thing the agent wrote. */
  message?: string
  /** Short relative time, e.g. "4m". */
  timeLabel?: string
  /** Extra footer content such as a host badge. */
  footer?: React.ReactNode
  /** The roving tab stop of a tile grid; omit for a lone tile. */
  tabStop?: boolean
  onOpen?: (id: string) => void
  onFocus?: (id: string) => void
  className?: string
}

const DEFAULT_DOT: Record<AgentWallTileState, AgentDotState> = {
  attention: 'waiting',
  working: 'working',
  done: 'done',
  idle: 'idle',
  failed: 'failed'
}

export function useAgentWallStateLabel(): (state: AgentWallTileState) => string {
  const t = useTranslate()
  return (state) => {
    switch (state) {
      case 'attention':
        return t('agentWall.state.attention', 'Needs you')
      case 'working':
        return t('agentWall.state.working', 'Working')
      case 'done':
        return t('agentWall.state.done', 'Finished')
      case 'idle':
        return t('agentWall.state.idle', 'Idle')
      case 'failed':
        return t('agentWall.state.failed', 'Failed')
    }
  }
}

export const AgentWallTile = memo(function AgentWallTile({
  id,
  agentType,
  title,
  context,
  state,
  stateLabel: stateLabelOverride,
  dotState,
  unread,
  ask,
  message,
  timeLabel,
  footer,
  tabStop,
  onOpen,
  onFocus,
  className
}: AgentWallTileProps): React.JSX.Element {
  const t = useTranslate()
  const defaultStateLabel = useAgentWallStateLabel()(state)
  const stateLabel = stateLabelOverride ?? defaultStateLabel
  return (
    <button
      type="button"
      data-agent-wall-tile={id}
      data-state={state}
      tabIndex={tabStop === undefined ? undefined : tabStop ? 0 : -1}
      onClick={() => onOpen?.(id)}
      onFocus={() => onFocus?.(id)}
      className={cn(
        'flex h-full min-h-32 w-full min-w-0 flex-col gap-2 rounded-lg border p-3 text-left transition-colors',
        'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
        state === 'attention'
          ? 'border-agent-question/40 bg-agent-question/[0.06] hover:border-agent-question/60 hover:bg-agent-question/10'
          : state === 'done'
            ? 'border-emerald-500/40 bg-emerald-500/[0.06] hover:border-emerald-500/60 hover:bg-emerald-500/10'
            : state === 'failed'
              ? 'border-destructive/40 bg-destructive/[0.06] hover:border-destructive/60 hover:bg-destructive/10'
              : 'border-border/60 bg-card hover:border-border hover:bg-accent/40',
        className
      )}
    >
      <span className="flex w-full min-w-0 items-center gap-1.5">
        {/* A bare <svg> flex item shrinks with the row. */}
        <span className="inline-flex shrink-0">
          <AgentTypeIcon agentType={agentType} size={14} />
        </span>
        <span
          className={cn(
            'min-w-0 flex-1 truncate text-[13px] text-foreground',
            unread ? 'font-semibold' : 'font-medium'
          )}
        >
          {title}
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground">
          <AgentStateDot state={dotState ?? DEFAULT_DOT[state]} unread={unread} title={null} />
          {stateLabel}
        </span>
      </span>
      {context ? (
        <span className="-mt-1 truncate text-[11px] text-muted-foreground">{context}</span>
      ) : null}
      {ask ? (
        <span className="flex w-full items-start gap-1 rounded-md bg-agent-question/15 px-1.5 py-1 text-xs text-agent-question-text ring-1 ring-inset ring-agent-question/25">
          <AgentQuestionIcon className="mt-0.5 size-3 shrink-0" />
          <span className="line-clamp-3 break-words">{ask}</span>
        </span>
      ) : message ? (
        <span className="line-clamp-3 break-words text-xs leading-snug text-foreground/90">
          {message}
        </span>
      ) : (
        <span className="text-xs text-muted-foreground">
          {t('agentWall.tile.noMessage', 'Nothing written yet')}
        </span>
      )}
      {footer || timeLabel ? (
        <span className="mt-auto flex w-full min-w-0 items-center gap-2 text-[11px] text-muted-foreground">
          {footer}
          {timeLabel ? <span className="ml-auto shrink-0 tabular-nums">{timeLabel}</span> : null}
        </span>
      ) : null}
    </button>
  )
})
