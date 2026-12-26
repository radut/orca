import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { useTranslate } from '@/i18n/use-translate'
import type { AgentCatalogEntry } from '@/lib/agent-catalog/agent-catalog'
import {
  FLOW_MAX_STEPS,
  flowStepIdFrom,
  type FlowStep
} from '../../../../shared/flows/flow-definition'

const WAIT_KIND = '__wait__'

export function newFlowStep(steps: readonly FlowStep[], agent: string, name: string): FlowStep {
  const id = flowStepIdFrom(name, new Set(steps.map((step) => step.id)))
  const previous = steps.at(-1)
  return { id, name, kind: 'agent', agent, instructions: '', after: previous ? [previous.id] : [] }
}

/** Moving a step drops "runs after" links that would point at a later step. */
function keepEarlierLinks(steps: FlowStep[]): FlowStep[] {
  const seen = new Set<string>()
  return steps.map((step) => {
    const after = step.after.filter((id) => seen.has(id))
    seen.add(step.id)
    return after.length === step.after.length ? step : { ...step, after }
  })
}

export function FlowStepsEditor({
  steps,
  agents,
  defaultAgent,
  onChange
}: {
  steps: FlowStep[]
  agents: AgentCatalogEntry[]
  defaultAgent: string
  onChange: (steps: FlowStep[]) => void
}): React.JSX.Element {
  const t = useTranslate()
  const update = (index: number, change: Partial<FlowStep>): void =>
    onChange(steps.map((step, at) => (at === index ? { ...step, ...change } : step)))
  const move = (index: number, by: -1 | 1): void => {
    const next = [...steps]
    const [step] = next.splice(index, 1)
    next.splice(index + by, 0, step)
    onChange(keepEarlierLinks(next))
  }
  const remove = (index: number): void => {
    const gone = steps[index].id
    onChange(
      steps
        .filter((_, at) => at !== index)
        .map((step) => ({ ...step, after: step.after.filter((id) => id !== gone) }))
    )
  }
  return (
    <div className="flex flex-col gap-3">
      {steps.map((step, index) => (
        <div key={step.id} className="flex flex-col gap-2 rounded-lg border border-border p-3">
          <div className="flex items-center gap-2">
            <span className="w-5 shrink-0 text-xs text-muted-foreground tabular-nums">
              {index + 1}
            </span>
            <Input
              aria-label={t('flows.editor.stepName', 'Step name')}
              value={step.name}
              maxLength={80}
              className="h-8 min-w-0 flex-1"
              onChange={(event) => update(index, { name: event.target.value })}
            />
            <Select
              value={step.kind === 'wait' ? WAIT_KIND : (step.agent ?? defaultAgent)}
              onValueChange={(value) =>
                value === WAIT_KIND
                  ? update(index, { kind: 'wait', agent: undefined, instructions: undefined })
                  : update(index, {
                      kind: 'agent',
                      agent: value,
                      instructions: step.instructions ?? ''
                    })
              }
            >
              <SelectTrigger size="sm" className="w-40 shrink-0">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {agents.map((agent) => (
                  <SelectItem key={agent.id} value={agent.id}>
                    {agent.label}
                  </SelectItem>
                ))}
                <SelectItem value={WAIT_KIND}>
                  {t('flows.editor.waitForMe', 'Wait for me')}
                </SelectItem>
              </SelectContent>
            </Select>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('flows.editor.moveUp', 'Move up')}
              disabled={index === 0}
              onClick={() => move(index, -1)}
            >
              <ArrowUp />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('flows.editor.moveDown', 'Move down')}
              disabled={index === steps.length - 1}
              onClick={() => move(index, 1)}
            >
              <ArrowDown />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('flows.editor.removeStep', 'Remove step')}
              onClick={() => remove(index)}
            >
              <Trash2 />
            </Button>
          </div>
          {step.kind === 'agent' ? (
            <Textarea
              aria-label={t('flows.editor.instructions', 'Instructions')}
              placeholder={t('flows.editor.instructionsPlaceholder', 'What this agent should do')}
              value={step.instructions ?? ''}
              rows={3}
              onChange={(event) => update(index, { instructions: event.target.value })}
            />
          ) : (
            <p className="text-xs text-muted-foreground">
              {t(
                'flows.editor.waitHint',
                'The run pauses here and shows you the earlier results. Continue goes on; Stop ends the run.'
              )}
            </p>
          )}
          {index > 0 ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
              <span className="text-muted-foreground">
                {t('flows.editor.runsAfter', 'Runs after and gets the results of:')}
              </span>
              {steps.slice(0, index).map((earlier) => (
                <label key={earlier.id} className="flex items-center gap-1.5">
                  <Checkbox
                    checked={step.after.includes(earlier.id)}
                    onCheckedChange={(checked) =>
                      update(index, {
                        after:
                          checked === true
                            ? steps
                                .slice(0, index)
                                .map((s) => s.id)
                                .filter((id) => id === earlier.id || step.after.includes(id))
                            : step.after.filter((id) => id !== earlier.id)
                      })
                    }
                  />
                  {earlier.name || t('flows.editor.unnamed', 'Unnamed step')}
                </label>
              ))}
            </div>
          ) : null}
        </div>
      ))}
      <Button
        variant="outline"
        size="sm"
        className="self-start"
        disabled={steps.length >= FLOW_MAX_STEPS}
        onClick={() =>
          onChange([
            ...steps,
            newFlowStep(
              steps,
              defaultAgent,
              t('flows.editor.newStepName', 'Step {{n}}', { n: steps.length + 1 })
            )
          ])
        }
      >
        <Plus />
        {steps.length >= FLOW_MAX_STEPS
          ? t('flows.editor.maxSteps', 'At most {{max}} steps', { max: FLOW_MAX_STEPS })
          : t('flows.editor.addStep', 'Add step')}
      </Button>
    </div>
  )
}
