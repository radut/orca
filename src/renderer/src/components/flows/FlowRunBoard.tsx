import { RotateCcw } from 'lucide-react'
import { AgentWallTile } from '@/components/agent-wall/AgentWallTile'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { openOrchestrationWorker } from '@/lib/open-orchestration-worker'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type {
  FlowRunStepView,
  FlowRunView,
  FlowStepState
} from '../../../../shared/flows/flow-run-types'
import { FLOW_STEP_TILE, flowRunIsLive, flowStepColumns } from './flow-step-tile'

export function useFlowStepStateLabel(): (state: FlowStepState) => string {
  const t = useTranslate()
  return (state) => {
    switch (state) {
      case 'waiting':
        return t('flows.step.waiting', 'Waiting')
      case 'working':
        return t('flows.step.working', 'Working')
      case 'needs_you':
        return t('flows.step.needsYou', 'Needs you')
      case 'done':
        return t('flows.step.done', 'Done')
      case 'failed':
        return t('flows.step.failed', 'Failed')
      case 'skipped':
        return t('flows.step.skipped', 'Skipped')
    }
  }
}

function WaitStepPanel({
  step,
  run,
  busy,
  onContinue,
  onStop
}: {
  step: FlowRunStepView
  run: FlowRunView
  busy: boolean
  onContinue: () => void
  onStop: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const inputs = run.steps.filter((entry) => step.step.after.includes(entry.step.id))
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-agent-question/40 bg-agent-question/[0.06] p-3">
      <span className="text-sm font-medium">
        {t('flows.wait.title', '{{step}} is waiting for you', { step: step.step.name })}
      </span>
      {inputs.map((input) => (
        <div key={input.step.id} className="flex flex-col gap-0.5">
          <span className="text-xs font-medium text-muted-foreground">{input.step.name}</span>
          <p className="max-h-40 overflow-y-auto text-xs whitespace-pre-wrap scrollbar-sleek">
            {input.summary ?? t('flows.wait.noReport', 'No report.')}
          </p>
        </div>
      ))}
      <div className="flex gap-2">
        <Button size="sm" disabled={busy} onClick={onContinue}>
          {t('flows.wait.continue', 'Continue')}
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={onStop}>
          {t('flows.wait.stop', 'Stop the run')}
        </Button>
      </div>
    </div>
  )
}

/** A run's steps left to right; side-by-side steps stack in one column. */
export function FlowRunBoard({
  run,
  target,
  busy,
  onContinue,
  onRetry,
  onStop
}: {
  run: FlowRunView
  target: RuntimeClientTarget
  busy: boolean
  onContinue: (stepId: string) => void
  onRetry: (stepId: string) => void
  onStop: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const label = useFlowStepStateLabel()
  const live = flowRunIsLive(run.state)
  const waiting = live
    ? run.steps.filter((step) => step.step.kind === 'wait' && step.state === 'needs_you')
    : []
  const nameOf = (id: string): string =>
    run.steps.find((entry) => entry.step.id === id)?.step.name ?? id
  const fallback = (step: FlowRunStepView): string | undefined => {
    switch (step.state) {
      case 'waiting':
        return step.step.after.length
          ? t('flows.step.startsAfter', 'Starts after {{steps}}', {
              steps: step.step.after.map(nameOf).join(', ')
            })
          : undefined
      case 'skipped':
        return t(
          'flows.step.skippedHint',
          'Did not run: the run stopped or an earlier step failed.'
        )
      case 'failed':
        return t('flows.step.failedHint', 'Stopped before it reported. Open it to see why.')
      case 'needs_you':
        return step.step.kind === 'wait'
          ? t('flows.step.waitHint', 'Waiting for you to continue.')
          : undefined
      case 'working':
      case 'done':
        return undefined
    }
  }
  const open = (step: FlowRunStepView): void => {
    if (!step.dispatchId) {
      return
    }
    openOrchestrationWorker(
      {
        dispatchId: step.dispatchId,
        title: step.step.name,
        worktreeId: step.worktreeId ?? run.workspaceId,
        chatSessionId: step.chatSessionId,
        host: 'local'
      },
      target
    )
  }
  return (
    <div className="flex flex-col gap-3">
      {run.startText ? (
        <p className="text-xs whitespace-pre-wrap text-muted-foreground">{run.startText}</p>
      ) : null}
      {waiting.map((step) => (
        <WaitStepPanel
          key={step.step.id}
          step={step}
          run={run}
          busy={busy}
          onContinue={() => onContinue(step.step.id)}
          onStop={onStop}
        />
      ))}
      <div className="scrollbar-sleek flex gap-3 overflow-x-auto pb-2">
        {flowStepColumns(run.steps).map((column) => (
          <div key={column[0]?.step.id} className="flex w-60 shrink-0 flex-col gap-3">
            {column.map((step) => {
              const tile = FLOW_STEP_TILE[step.state]
              return (
                <div key={step.step.id} className="flex flex-col gap-1">
                  <AgentWallTile
                    id={step.step.id}
                    agentType={step.step.kind === 'agent' ? step.step.agent : null}
                    title={step.step.name}
                    context={
                      step.step.kind === 'wait'
                        ? t('flows.step.waitKind', 'Wait for me')
                        : step.attempts > 1
                          ? t('flows.step.attempt', 'Try {{n}}', { n: step.attempts })
                          : undefined
                    }
                    state={tile.state}
                    dotState={tile.dot}
                    stateLabel={label(step.state)}
                    message={step.note ?? step.summary ?? fallback(step)}
                    className="min-h-28"
                    onOpen={() => open(step)}
                  />
                  {step.state === 'failed' &&
                  run.state !== 'stopped' &&
                  step.step.kind === 'agent' ? (
                    <Button
                      size="xs"
                      variant="outline"
                      className="self-start"
                      disabled={busy}
                      onClick={() => onRetry(step.step.id)}
                    >
                      <RotateCcw />
                      {t('flows.step.retry', 'Retry')}
                    </Button>
                  ) : null}
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}
