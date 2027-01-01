import { randomUUID } from 'node:crypto'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { readSessionWorkers } from '../runtime/rpc/methods/orchestration/worker/session-workers-method'
import { isInBotHome } from '../bots/workspaces/bot-home-membership'
import type { FlowDraftView, FlowRunRecord } from '../../shared/flows/flow-run-types'
import { flowSessionId } from './flow-caller'
import { buildFlowDraftPrompt, parseFlowDraft } from './flow-prompt'
import { flowStepReport } from './flow-run-view'
import { findStepTask, startFlowStepWorker } from './flow-step-start'

const DRAFT_TITLE = 'Draft flow steps'
/** Drafts are throwaway: kept in memory only, the newest few. */
const DRAFTS_KEPT = 10

type Draft = { record: FlowRunRecord; agent: string; agents: string[]; error?: string }

/** Asks one agent, as an ordinary worker, to turn a description into steps; nothing runs them. */
export class FlowDrafts {
  private readonly drafts = new Map<string, Draft>()

  constructor(private readonly runtime: OrcaRuntimeService) {}

  start(args: {
    workspaceId: string
    agent: string
    agents: string[]
    description: string
  }): string {
    if (isInBotHome(this.runtime.parts.bots.records, { workspaceId: args.workspaceId })) {
      throw new Error('Flows cannot run in an agent’s home folder. Pick another workspace.')
    }
    const id = `flowdraft_${randomUUID()}`
    const sessionId = flowSessionId(id)
    const run = this.runtime.parts.orchestration.getOrchestrationDb().runs.createRun({
      objective: DRAFT_TITLE,
      coordinatorHandle: null,
      coordinatorPaneKey: null,
      coordinatorOrcaSessionId: sessionId
    })
    const record: FlowRunRecord = {
      id,
      flowId: '',
      flowName: '',
      workspaceId: args.workspaceId,
      runId: run.id,
      sessionId,
      steps: [],
      startText: '',
      createdAt: Date.now(),
      stoppedAt: null,
      attempts: {}
    }
    const agents = args.agents.includes(args.agent) ? args.agents : [args.agent, ...args.agents]
    const draft: Draft = { record, agent: args.agent, agents }
    this.drafts.set(id, draft)
    for (const old of [...this.drafts.keys()].slice(0, -DRAFTS_KEPT)) {
      this.drafts.delete(old)
    }
    void startFlowStepWorker(this.runtime, record, {
      title: DRAFT_TITLE,
      agent: args.agent,
      spec: buildFlowDraftPrompt(args.description, agents),
      deps: [],
      requestId: `flow-draft:${id}`
    }).catch((error: unknown) => {
      if (!findStepTask(this.runtime, record, DRAFT_TITLE)) {
        draft.error = error instanceof Error ? error.message : String(error)
      }
    })
    return id
  }

  async view(id: string): Promise<FlowDraftView> {
    const draft = this.drafts.get(id)
    if (!draft) {
      return { state: 'failed', error: 'This draft is gone. Describe the flow again.' }
    }
    if (draft.error) {
      return { state: 'failed', error: draft.error }
    }
    const taskId = findStepTask(this.runtime, draft.record, DRAFT_TITLE)
    const task = taskId
      ? this.runtime.parts.orchestration.getOrchestrationDb().tasks.getTask(taskId)
      : undefined
    const workers = await readSessionWorkers(this.runtime, draft.record.sessionId, {
      lostTerminalsEnded: true
    })
    const worker = workers[0]
    if (task?.status === 'completed') {
      try {
        const report = flowStepReport(task.result, 40_000) ?? ''
        return { state: 'done', ...parseFlowDraft(report, draft.agents, draft.agent) }
      } catch (error) {
        return {
          state: 'failed',
          error: `The agent’s answer was not a usable list of steps: ${error instanceof Error ? error.message : String(error)}`
        }
      }
    }
    if (task?.status === 'failed' || worker?.state === 'failed' || worker?.state === 'stopped') {
      return {
        state: 'failed',
        error: flowStepReport(task?.result ?? null) ?? 'The agent stopped.'
      }
    }
    return {
      state: 'working',
      dispatchId: worker?.dispatchId ?? null,
      chatSessionId: worker?.chatSessionId ?? null
    }
  }
}
