import { randomUUID } from 'node:crypto'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { readSessionWorkers } from '../runtime/rpc/methods/orchestration/worker/session-workers-method'
import { stopWorkerAndHelpers } from '../runtime/rpc/methods/orchestration/worker/worker-stop'
import { isInBotHome } from '../bots/workspaces/bot-home-membership'
import { runKeyedSerializedOperation } from '../../shared/concurrency/keyed-serialized-operations'
import { FLOW_MAX_CONCURRENT_STEPS, type Flow } from '../../shared/flows/flow-definition'
import type { FlowRunRecord, FlowRunView } from '../../shared/flows/flow-run-types'
import type { FlowStore } from './flow-store'
import { buildFlowRunView, flowStepReport, runnableFlowSteps } from './flow-run-view'
import { buildFlowStepPrompt } from './flow-prompt'
import { flowSessionId } from './flow-caller'
import {
  findStepTask,
  flowStepRequestId,
  startFlowStepWorker,
  stepStartCommitted
} from './flow-step-start'
import { errorMessage } from '../../shared/errors/error-message'

const STOPPED_RESULT = 'Stopped by the person running the flow.'

/** Runs saved flows on this runtime: each run is one orchestration Run that Orca coordinates. */
export class FlowRunner {
  private readonly queues = new Map<string, Promise<void>>()

  constructor(
    private readonly runtime: OrcaRuntimeService,
    readonly store: FlowStore
  ) {}

  private serialized<T>(runId: string, work: () => Promise<T>): Promise<T> {
    return runKeyedSerializedOperation(this.queues, runId, work)
  }

  start(flow: Flow, startText: string): Promise<FlowRunView> {
    if (isInBotHome(this.runtime.parts.bots.records, { workspaceId: flow.workspaceId })) {
      throw new Error('Flows cannot run in an agent’s home folder. Pick another workspace.')
    }
    const id = `flowrun_${randomUUID()}`
    const sessionId = flowSessionId(id)
    const run = this.runtime.parts.orchestration.getOrchestrationDb().runs.createRun({
      objective: `Flow: ${flow.name}`,
      coordinatorHandle: null,
      coordinatorPaneKey: null,
      coordinatorOrcaSessionId: sessionId
    })
    const record: FlowRunRecord = {
      id,
      flowId: flow.id,
      flowName: flow.name,
      workspaceId: flow.workspaceId,
      runId: run.id,
      sessionId,
      steps: flow.steps,
      startText,
      createdAt: Date.now(),
      stoppedAt: null,
      attempts: {}
    }
    this.store.addRun(record)
    return this.advance(id)
  }

  async view(runId: string): Promise<FlowRunView> {
    const record = this.store.getRun(runId)
    if (!record) {
      throw new Error('This flow run no longer exists.')
    }
    return this.viewOf(record)
  }

  private async viewOf(record: FlowRunRecord): Promise<FlowRunView> {
    const db = this.runtime.parts.orchestration.getOrchestrationDb()
    const tasks = new Map(
      db.tasks
        .listTasks({ runId: record.runId })
        .map((task) => [task.id, { status: task.status, result: task.result }])
    )
    const workers = await readSessionWorkers(this.runtime, record.sessionId, {
      lostTerminalsEnded: true
    })
    // Newest first: the first worker seen for a Task is its current one.
    const byTask = new Map<string, (typeof workers)[number]>()
    for (const worker of workers) {
      if (!byTask.has(worker.taskId)) {
        byTask.set(worker.taskId, worker)
      }
    }
    return buildFlowRunView(record, tasks, byTask)
  }

  /** Starts whatever may start now; safe to call any time, from any event. */
  advance(runId: string): Promise<FlowRunView> {
    return this.serialized(runId, async () => {
      const record = this.store.getRun(runId)
      if (!record) {
        throw new Error('This flow run no longer exists.')
      }
      let view = await this.viewOf(record)
      const busy = view.steps.filter((s) => s.state === 'working' || s.state === 'needs_you')
      let room = FLOW_MAX_CONCURRENT_STEPS - busy.filter((s) => s.step.kind === 'agent').length
      for (const next of runnableFlowSteps(view)) {
        if (next.step.kind === 'wait') {
          this.openWaitStep(record, next.step.id, view)
          continue
        }
        if (room <= 0) {
          continue
        }
        room -= 1
        void this.startAgentStep(record, next.step.id, view).catch(warn)
      }
      view = await this.viewOf(record)
      return view
    })
  }

  private inputsOf(view: FlowRunView, stepId: string): string[] {
    const step = view.steps.find((entry) => entry.step.id === stepId)
    return (step?.step.after ?? []).flatMap((id) => {
      const taskId = view.steps.find((entry) => entry.step.id === id)?.taskId
      return taskId ? [taskId] : []
    })
  }

  private openWaitStep(record: FlowRunRecord, stepId: string, view: FlowRunView): void {
    const step = record.steps.find((entry) => entry.id === stepId)!
    const task = this.runtime.parts.orchestration.getOrchestrationDb().tasks.createTask({
      runId: record.runId,
      spec: `Wait for the person running the flow to continue after: ${step.name}`,
      taskTitle: step.name,
      deps: this.inputsOf(view, stepId)
    })
    this.store.updateRun(record.id, (run) => {
      run.attempts[stepId] = [
        ...(run.attempts[stepId] ?? []),
        { taskId: task.id, startedAt: Date.now() }
      ]
    })
  }

  /** Records the attempt before starting, so a restart finds a start it may have made. */
  private async startAgentStep(
    record: FlowRunRecord,
    stepId: string,
    view: FlowRunView
  ): Promise<void> {
    const step = record.steps.find((entry) => entry.id === stepId)!
    const attempt = (record.attempts[stepId]?.length ?? 0) + 1
    const requestId = flowStepRequestId(record, stepId, attempt)
    const db = this.runtime.parts.orchestration.getOrchestrationDb()
    const inputs = step.after.map((id) => {
      const input = view.steps.find((entry) => entry.step.id === id)!
      const task = input.taskId ? db.tasks.getTask(input.taskId) : undefined
      return {
        stepName: input.step.name,
        report: flowStepReport(task?.result ?? null) ?? '(no report)'
      }
    })
    this.store.updateRun(record.id, (run) => {
      run.attempts[stepId] = [
        ...(run.attempts[stepId] ?? []),
        { taskId: null, startedAt: Date.now() }
      ]
    })
    let taskId: string | null = null
    let error: string | undefined
    try {
      const receipt = await startFlowStepWorker(this.runtime, record, {
        title: step.name,
        agent: step.agent!,
        spec: buildFlowStepPrompt({
          flowName: record.flowName,
          step,
          startText: record.startText,
          inputs
        }),
        deps: this.inputsOf(view, stepId),
        requestId
      })
      taskId = findStepTask(this.runtime, record, step.name, receipt)
    } catch (caught) {
      taskId = findStepTask(this.runtime, record, step.name)
      error = taskId ? undefined : errorMessage(caught)
    }
    const stored = this.store.updateRun(record.id, (run) => {
      const latest = run.attempts[stepId]?.at(-1)
      if (latest) {
        latest.taskId = taskId
        if (error) {
          latest.error = error
        }
      }
    })
    if (stored.stoppedAt !== null) {
      // Stop landed while this step was starting: end what it started too.
      await this.stopSteps(await this.viewOf(stored))
      return
    }
    void this.advance(record.id).catch(warn)
  }

  continueStep(runId: string, stepId: string): Promise<FlowRunView> {
    return this.settleWaitStep(
      runId,
      stepId,
      'completed',
      'Continued by the person running the flow.'
    )
  }

  private async settleWaitStep(
    runId: string,
    stepId: string,
    status: 'completed' | 'failed',
    result: string
  ): Promise<FlowRunView> {
    await this.serialized(runId, async () => {
      const record = this.store.getRun(runId)
      const taskId = record?.attempts[stepId]?.at(-1)?.taskId
      const step = record?.steps.find((entry) => entry.id === stepId)
      if (!record || !taskId || step?.kind !== 'wait' || record.stoppedAt !== null) {
        throw new Error('This step is not waiting for you.')
      }
      this.runtime.parts.orchestration
        .getOrchestrationDb()
        .taskStatus.updateTaskStatus(taskId, status, result)
    })
    return this.advance(runId)
  }

  async retry(runId: string, stepId: string): Promise<FlowRunView> {
    const view = await this.view(runId)
    const step = view.steps.find((entry) => entry.step.id === stepId)
    if (!step || step.state !== 'failed' || view.state === 'stopped') {
      throw new Error('Only a failed step of a run that is still going can be retried.')
    }
    if (step.step.kind === 'wait') {
      throw new Error('A waiting step is not retried; start the flow again.')
    }
    await this.serialized(runId, async () => {
      const record = this.store.getRun(runId)
      const fresh = record ? await this.viewOf(record) : null
      const current = fresh?.steps.find((entry) => entry.step.id === stepId)
      if (!record || !fresh || current?.state !== 'failed' || fresh.state === 'stopped') {
        throw new Error('Only a failed step of a run that is still going can be retried.')
      }
      const working = fresh.steps.filter(
        (s) => s.step.kind === 'agent' && (s.state === 'working' || s.state === 'needs_you')
      ).length
      if (working >= FLOW_MAX_CONCURRENT_STEPS) {
        throw new Error('Too many steps are working right now. Retry when one finishes.')
      }
      void this.startAgentStep(record, stepId, fresh).catch(warn)
    })
    return this.view(runId)
  }

  /** Ends the run: its working steps stop, nothing else starts. */
  async stop(runId: string): Promise<FlowRunView> {
    const view = await this.serialized(runId, async () => {
      const record = this.store.updateRun(runId, (run) => {
        run.stoppedAt ??= Date.now()
      })
      return this.viewOf(record)
    })
    await this.stopSteps(view)
    return this.view(runId)
  }

  private async stopSteps(view: FlowRunView): Promise<void> {
    const db = this.runtime.parts.orchestration.getOrchestrationDb()
    await Promise.all(
      view.steps.map(async (step) => {
        if (step.dispatchId) {
          await stopWorkerAndHelpers(this.runtime, step.dispatchId, undefined).catch(warn)
        }
        const task = step.taskId ? db.tasks.getTask(step.taskId) : undefined
        if (task && task.status !== 'completed' && task.status !== 'failed') {
          db.taskStatus.updateTaskStatus(task.id, 'failed', STOPPED_RESULT)
        }
      })
    )
  }

  /** Removes a flow; its runs still going are stopped first so no worker is left unowned. */
  async deleteFlow(flowId: string): Promise<void> {
    for (const run of this.store.listRuns(flowId)) {
      if (run.stoppedAt === null) {
        await this.stop(run.id)
      }
    }
    this.store.deleteFlow(flowId)
  }

  /** After a restart: settle starts that were cut off, then carry every open run on. */
  async resume(): Promise<void> {
    for (const record of this.store.listRuns()) {
      if (record.stoppedAt !== null) {
        continue
      }
      this.store.updateRun(record.id, (run) => {
        for (const [stepId, attempts] of Object.entries(run.attempts)) {
          const latest = attempts.at(-1)
          if (!latest || latest.taskId || latest.error) {
            continue
          }
          const step = run.steps.find((entry) => entry.id === stepId)
          const requestId = flowStepRequestId(run, stepId, attempts.length)
          if (!stepStartCommitted(this.runtime, run, requestId)) {
            attempts.pop()
          } else {
            latest.taskId = step ? findStepTask(this.runtime, run, step.name) : null
            latest.error = latest.taskId ? undefined : 'Orca stopped while this step was starting.'
          }
        }
      })
      await this.advance(record.id).catch(warn)
    }
  }
}

function warn(error: unknown): void {
  console.warn('[flows]', error)
}
