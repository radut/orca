import { useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { formatUiRelativeTime } from '@/i18n/relative-time-format'
import { cn } from '@/lib/class-names'
import type { FlowRunState, FlowRunView } from '../../../../shared/flows/flow-run-types'

export function useFlowRunStateLabel(): (state: FlowRunState) => string {
  const t = useTranslate()
  return (state) => {
    switch (state) {
      case 'running':
        return t('flows.run.running', 'Running')
      case 'needs_you':
        return t('flows.run.needsYou', 'Needs you')
      case 'done':
        return t('flows.run.done', 'Done')
      case 'failed':
        return t('flows.run.failed', 'Failed')
      case 'stopped':
        return t('flows.run.stopped', 'Stopped')
    }
  }
}

/** Past runs of one flow, newest first; picking one shows its steps above. */
export function FlowRunHistory({
  runs,
  selectedId,
  onSelect
}: {
  runs: FlowRunView[]
  selectedId: string | null
  onSelect: (runId: string) => void
}): React.JSX.Element | null {
  const t = useTranslate()
  const label = useFlowRunStateLabel()
  const [now] = useState(Date.now)
  if (runs.length === 0) {
    return null
  }
  return (
    <div className="flex flex-col gap-1">
      <span className="text-2xs font-semibold tracking-wider text-muted-foreground uppercase">
        {t('flows.history.title', 'Past runs')}
      </span>
      <ul className="flex flex-col">
        {runs.map((run) => (
          <li key={run.id}>
            <button
              type="button"
              data-current={run.id === selectedId ? 'true' : undefined}
              className={cn(
                'flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent',
                run.id === selectedId && 'bg-accent'
              )}
              onClick={() => onSelect(run.id)}
            >
              <span className="w-24 shrink-0">{label(run.state)}</span>
              <span className="min-w-0 flex-1 truncate text-muted-foreground">
                {run.startText || t('flows.history.noStartText', 'No starting text')}
              </span>
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                {formatUiRelativeTime(run.createdAt - now)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
