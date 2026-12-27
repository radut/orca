import {
  sessionWorkerAgentState,
  type OrchestrationSessionWorker
} from '../../shared/orchestration-session-workers'
import { sliceAtCodeUnitLimit } from '../../shared/text/surrogate-safe-text-slice'
import type {
  FlowRunRecord,
  FlowRunState,
  FlowRunStepView,
  FlowRunView,
  FlowStepState
} from '../../shared/flows/flow-run-types'

/** What a Task says about a step, read from the Run. */
export type FlowTaskFacts = { status: string; result: string | null }

const SUMMARY_MAX = 600
/** How much of an earlier step's report the next step receives. */
export const FLOW_REPORT_MAX = 6_000

/** A worker's final report as the next step reads it: subject and body, never its transcript. */
export function flowStepReport(result: string | null, max = FLOW_REPORT_MAX): string | null {
  if (!result) {
    return null
  }
  let text = result
  try {
    const parsed: unknown = JSON.parse(result)
    if (parsed && typeof parsed === 'object') {
      const field = (key: string): string => {
        const value: unknown = Reflect.get(parsed, key)
        return typeof value === 'string' ? value.trim() : ''
      }
      const subject = field('subject')
      const body = field('body')
      const report = field('reportPath') ? `Report file: ${field('reportPath')}` : ''
      text = [subject, body, report].filter(Boolean).join('\n\n')
    }
  } catch {
    // A plain-text result is its own report.
  }
  return sliceAtCodeUnitLimit(text.trim(), max) || null
}

function workerStepState(worker: OrchestrationSessionWorker): FlowStepState {
  if (worker.state === 'completed') {
    return 'done'
  }
  if (worker.state === 'failed' || worker.state === 'stopped') {
    return 'failed'
  }
  const agent = sessionWorkerAgentState(worker)
  return worker.pendingQuestion || agent === 'blocked' || agent === 'waiting'
    ? 'needs_you'
    : 'working'
}

function taskStepState(kind: 'agent' | 'wait', task: FlowTaskFacts | undefined): FlowStepState {
  if (task?.status === 'completed') {
    return 'done'
  }
  if (task?.status === 'failed' || task?.status === 'blocked') {
    return 'failed'
  }
  return kind === 'wait' && task ? 'needs_you' : 'working'
}

/** Every step's state, derived from the stored attempts and what the Run now says. */
export function buildFlowRunView(
  record: FlowRunRecord,
  tasks: ReadonlyMap<string, FlowTaskFacts>,
  workers: ReadonlyMap<string, OrchestrationSessionWorker>
): FlowRunView {
  const byId = new Map<string, FlowRunStepView>()
  const steps = record.steps.map((step): FlowRunStepView => {
    const attempts = record.attempts[step.id] ?? []
    const latest = attempts.at(-1)
    const inputs = step.after.map((id) => byId.get(id))
    const depth = Math.max(-1, ...inputs.map((input) => input?.depth ?? 0)) + 1
    const task = latest?.taskId ? tasks.get(latest.taskId) : undefined
    const worker = latest?.taskId ? workers.get(latest.taskId) : undefined
    let state: FlowStepState
    if (!latest) {
      state =
        record.stoppedAt !== null ||
        inputs.some((input) => input?.state === 'failed' || input?.state === 'skipped')
          ? 'skipped'
          : 'waiting'
    } else if (latest.error) {
      state = 'failed'
    } else if (worker) {
      state = workerStepState(worker)
    } else {
      state = taskStepState(step.kind, task)
    }
    if (record.stoppedAt !== null && (state === 'working' || state === 'needs_you')) {
      state = 'failed'
    }
    const summary =
      latest?.error ??
      (state === 'failed' && record.stoppedAt !== null && !task?.result
        ? 'Stopped.'
        : flowStepReport(task?.result ?? null, SUMMARY_MAX))
    const view: FlowRunStepView = {
      step,
      state,
      depth,
      taskId: latest?.taskId ?? null,
      dispatchId: worker?.dispatchId ?? null,
      chatSessionId: worker?.chatSessionId ?? null,
      paneKey: worker?.paneKey ?? null,
      worktreeId: worker?.worktreeId ?? null,
      summary,
      note: state === 'working' ? (worker?.progressNote ?? null) : null,
      attempts: attempts.length,
      startedAt: latest?.startedAt ?? null
    }
    byId.set(step.id, view)
    return view
  })
  return {
    id: record.id,
    flowId: record.flowId,
    flowName: record.flowName,
    workspaceId: record.workspaceId,
    runId: record.runId,
    state: flowRunState(record, steps),
    startText: record.startText,
    createdAt: record.createdAt,
    stoppedAt: record.stoppedAt,
    steps
  }
}

function flowRunState(record: FlowRunRecord, steps: FlowRunStepView[]): FlowRunState {
  if (record.stoppedAt !== null) {
    return 'stopped'
  }
  if (steps.some((step) => step.state === 'needs_you')) {
    return 'needs_you'
  }
  if (steps.some((step) => step.state === 'working' || step.state === 'waiting')) {
    return 'running'
  }
  return steps.every((step) => step.state === 'done') ? 'done' : 'failed'
}

/** Steps whose inputs are all done and that have not started: the next ones to start. */
export function runnableFlowSteps(view: FlowRunView): FlowRunStepView[] {
  if (view.state === 'stopped') {
    return []
  }
  const byId = new Map(view.steps.map((step) => [step.step.id, step]))
  return view.steps.filter(
    (step) =>
      step.state === 'waiting' &&
      step.attempts === 0 &&
      step.step.after.every((id) => byId.get(id)?.state === 'done')
  )
}
