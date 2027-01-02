import StatusIndicator, {
  type Status
} from '@/components/sidebar/workspace-card/surface/StatusIndicator'
import { useTranslate } from '@/i18n/use-translate'
import { useProgressNoteAge } from '@/lib/orchestration-progress-note-label'
import { cn } from '@/lib/class-names'
import { sessionWorkerNeverStarted } from '#shared/orchestration-session-workers'
import type { OrchestrationSessionWorker } from '#shared/orchestration-session-workers'
import { ActivitySection } from './ActivitySection'
import { ActivityRowButton } from './ActivityRowButton'
import type { RunTaskRow, RunTaskState } from './run-tasks'
import type { RunTasksRead } from './use-run-tasks'

const STATE_INDICATOR: Record<RunTaskState, Status> = {
  waiting: 'inactive',
  ready: 'inactive',
  running: 'working',
  needsAnswer: 'permission',
  done: 'done',
  failed: 'failed',
  unknown: 'unconfirmed'
}

function useStateLabel(): (state: RunTaskState) => string {
  const t = useTranslate()
  return (state) => {
    switch (state) {
      case 'waiting':
        return t('bots.activity.runTasks.waiting', 'Waiting')
      case 'ready':
        return t('bots.activity.runTasks.ready', 'Ready')
      case 'running':
        return t('bots.activity.runTasks.running', 'Running')
      case 'needsAnswer':
        return t('bots.activity.runTasks.needsAnswer', 'Needs an answer')
      case 'done':
        return t('bots.activity.runTasks.done', 'Done')
      case 'failed':
        return t('bots.activity.runTasks.failed', 'Failed')
      case 'unknown':
        return t('bots.activity.runTasks.unknown', 'Unknown')
    }
  }
}

function RunTaskLine({
  row,
  stateLabel,
  onOpen
}: {
  row: RunTaskRow
  stateLabel: string
  onOpen?: (worker: OrchestrationSessionWorker) => void
}): React.JSX.Element {
  const t = useTranslate()
  const { worker } = row
  const note = worker?.progressNote?.trim() || null
  const noteAge = useProgressNoteAge(worker?.progressUpdatedAt)
  const openable = worker && onOpen && !sessionWorkerNeverStarted(worker)
  return (
    <div className="flex w-full min-w-0 rounded-sm has-[button:enabled:hover]:bg-accent">
      <ActivityRowButton
        disabled={!openable}
        onClick={openable ? () => onOpen(worker) : undefined}
        aria-label={`${row.title}, ${stateLabel}`}
        icon={<StatusIndicator status={STATE_INDICATOR[row.state]} showTooltip={false} />}
        title={row.title}
        meta={stateLabel}
        metaClassName={cn(
          'max-w-[50%] truncate',
          row.state === 'failed' && 'text-destructive',
          row.state === 'needsAnswer' && 'text-foreground'
        )}
        detail={
          row.deps.length > 0 || note ? (
            <span className="flex min-w-0 flex-col text-2xs text-muted-foreground">
              {row.deps.length > 0 ? (
                <span className="truncate">
                  {t('bots.activity.runTasks.dependsOn', 'After {{tasks}}', {
                    tasks: row.deps.join(', ')
                  })}
                </span>
              ) : null}
              {note ? (
                <span className="flex min-w-0 whitespace-pre">
                  <span className="min-w-[4ch] truncate">{note}</span>
                  <span className="shrink-0">{` ${noteAge}`}</span>
                </span>
              ) : null}
            </span>
          ) : null
        }
      />
    </div>
  )
}

function Notice({ children }: { children: React.ReactNode }): React.JSX.Element {
  return <p className="px-2 py-1.5 text-xs text-muted-foreground">{children}</p>
}

/** The coordinator's current run, one row per task: state, what it waits on, the last note. Read only. */
export function RunTasksSection({
  read,
  rows,
  onOpen
}: {
  read: RunTasksRead
  rows: readonly RunTaskRow[]
  onOpen?: (worker: OrchestrationSessionWorker) => void
}): React.JSX.Element {
  const t = useTranslate()
  const stateLabel = useStateLabel()
  const done = rows.filter((row) => row.state === 'done').length
  const title =
    rows.length > 0
      ? t('bots.activity.runTasks.titleDone', 'Run tasks · {{done}} of {{total}} done', {
          done,
          total: rows.length
        })
      : t('bots.activity.runTasks.title', 'Run tasks')
  return (
    <ActivitySection title={title}>
      {read.kind === 'loading' ? (
        <Notice>{t('bots.activity.runTasks.loading', 'Loading tasks…')}</Notice>
      ) : read.kind === 'error' ? (
        <Notice>{t('bots.activity.runTasks.error', "Couldn't read this run's tasks.")}</Notice>
      ) : rows.length === 0 ? (
        <Notice>{t('bots.activity.runTasks.empty', 'No tasks in this run yet.')}</Notice>
      ) : (
        rows.map((row) => (
          <RunTaskLine key={row.id} row={row} stateLabel={stateLabel(row.state)} onOpen={onOpen} />
        ))
      )}
    </ActivitySection>
  )
}
