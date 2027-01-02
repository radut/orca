import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { WorkerStartParams } from '../../shared/rpc-contract/orchestration/orchestration-worker-start-params'
import { startWorker } from '../runtime/rpc/methods/orchestration/worker/worker-start-method'
import type { FlowRunRecord } from '../../shared/flows/flow-run-types'
import { flowCaller, flowSessionId } from './flow-caller'

const START_METHOD = 'orchestration.workerStart'

/** One key per attempt, so a start Orca already committed is never made twice. */
export function flowStepRequestId(record: FlowRunRecord, stepId: string, attempt: number): string {
  return `flow:${record.id}:${stepId}:${attempt}`
}

function receiptTaskId(receipt: unknown): string | null {
  return receipt &&
    typeof receipt === 'object' &&
    'taskId' in receipt &&
    typeof receipt.taskId === 'string'
    ? receipt.taskId
    : null
}

/** The Task a start made: from its receipt, else the newest Task of that title no attempt owns. */
export function findStepTask(
  runtime: Pick<OrcaRuntimeService, 'parts'>,
  record: FlowRunRecord,
  title: string,
  receipt?: unknown
): string | null {
  const fromReceipt = receiptTaskId(receipt)
  if (fromReceipt) {
    return fromReceipt
  }
  const owned = new Set(
    Object.values(record.attempts).flatMap((attempts) => attempts.map((a) => a.taskId))
  )
  const tasks = runtime.parts.orchestration
    .getOrchestrationDb()
    .tasks.listTasks({ runId: record.runId })
  return (
    tasks.toReversed().find((task) => task.task_title === title && !owned.has(task.id))?.id ?? null
  )
}

/** Whether the start under this key reached the database before Orca stopped. */
export function stepStartCommitted(
  runtime: Pick<OrcaRuntimeService, 'parts'>,
  record: FlowRunRecord,
  requestId: string
): boolean {
  const caller = flowCaller(flowSessionId(record.id), record.workspaceId)
  return (
    runtime.parts.orchestration
      .getOrchestrationDb()
      .mutationReceipts.getMutationReceipt(caller.address, requestId) !== undefined
  )
}

/** Starts one agent step as an ordinary worker in the flow's workspace, as worker-start does. */
export async function startFlowStepWorker(
  runtime: OrcaRuntimeService,
  record: FlowRunRecord,
  args: { title: string; agent: string; spec: string; deps: string[]; requestId: string }
): Promise<unknown> {
  const caller = flowCaller(flowSessionId(record.id), record.workspaceId)
  const params = WorkerStartParams.parse({
    from: caller.address,
    run: record.runId,
    spec: args.spec,
    taskTitle: args.title,
    agent: args.agent,
    worktree: `id:${record.workspaceId}`,
    ...(args.deps.length ? { deps: JSON.stringify(args.deps) } : {})
  })
  return startWorker(params, {
    runtime,
    orchestrationCaller: caller,
    orchestrationMutation: {
      callerFingerprint: caller.address,
      requestId: args.requestId,
      method: START_METHOD,
      payloadHash: args.requestId
    }
  })
}
