import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { OrcaRuntimeService } from '../../../../../orca-runtime'
import type { RpcContext } from '../../../../core'
import { lazyZodSchema } from '../../../../../../../shared/schema/lazy-zod-schema'
import { WorkerStartParams } from '../../../../../../../shared/rpc-contract/orchestration/orchestration-worker-start-params'
import { OrchestrationError } from '../../../../../orchestration/orchestration-error'
import { runLifecycleWriteTransaction } from '../../../../../orchestration/db/lifecycle-write-transaction-runner'
import { getRemoteDispatch } from '../../../../../orchestration/db/remote-owned/remote-dispatch-records'
import { getRemoteRunLink } from '../../../../../orchestration/db/remote-owned/remote-run-links'
import { getLiveRemotePlacement } from '../../../../../orchestration/db/remote-owned/remote-placement-hold'
import { settleRemoteAttemptHere } from '../../../../../orchestration/db/remote-owned/remote-placements'
import {
  beginTaskMove,
  failTaskMove,
  finishTaskMove
} from '../../../../../orchestration/db/session-archive/session-archive-records'
import { callRemoteOwnedServer } from '../../../../../orchestration/federation/remote-owned/remote-owned-calls'
import { startRemoteOwnedWorker } from '../../../../../orchestration/federation/remote-owned/remote-owned-start'
import { defineOrchestrationMethod } from '../../access/orchestration-method-access'
import { startWorker } from '../worker-start-method'
import { sealWorkerForMove } from './worker-session-seal'
import { federationLeases } from './worker-move-leases'

/** `here` places the worker on this Orca, the coordinator. */
export const MOVE_TO_HERE = 'here'
const SEAL_TIMEOUT_MS = 180_000

export const WorkerMoveParams = lazyZodSchema(() =>
  z.object({
    dispatch: z.string().min(1),
    /** A paired server's name or id, or `here`. */
    to: z.string().min(1),
    from: z.string().min(1),
    /** The project on the target; defaults to the one the worker was started with. */
    repo: z.string().min(1).optional(),
    force: z.boolean().optional()
  })
)
type MoveParams = z.infer<typeof WorkerMoveParams>

export type WorkerMoveCaller = Pick<
  RpcContext,
  'runtime' | 'orchestrationMutation' | 'orchestrationCompatibilityEvidence' | 'orchestrationCaller'
>

export const ORCHESTRATION_WORKER_MOVE_METHODS = [
  defineOrchestrationMethod({
    name: 'orchestration.workerMove',
    // The move runs on the coordinator: it seals the worker where it runs and starts it elsewhere.
    access: { kind: 'localOnly', targets: { dispatch: 'dispatch' } },
    permission: 'workspace',
    params: WorkerMoveParams,
    handler: (params, ctx) => moveWorker(params, ctx, 'moving')
  })
]

/**
 * Moves a worker at a turn boundary, or resumes a lost one (`resuming`): seal it where it runs
 * (stop, archive its last turn, fence), then start a retry of its Task on the target that restores
 * the archive and resumes the conversation. The Task's move generation fences every step, so two
 * moves or a move and a resume never both place it.
 */
export async function moveWorker(
  params: MoveParams,
  ctx: WorkerMoveCaller,
  kind: 'moving' | 'resuming'
): Promise<unknown> {
  const { runtime } = ctx
  const db = runtime.getOrchestrationDb()
  const source = describeSource(runtime, params.dispatch)
  const target =
    params.to === MOVE_TO_HERE ? null : await runtime.resolveOrchestrationWorkerServer(params.to)
  if ((target?.environmentId ?? null) === source.environmentId) {
    throw new OrchestrationError(
      'invalid_argument',
      `Dispatch ${params.dispatch} already runs on ${params.to}. No effects were applied.`,
      { effectsApplied: false }
    )
  }
  const generation = runLifecycleWriteTransaction(db.db, 'begin_task_move', () =>
    currentDispatchOf(runtime, source) === params.dispatch
      ? beginTaskMove(db, source.taskId, params.dispatch, kind)
      : null
  )
  if (generation === null) {
    throw new OrchestrationError(
      'move_in_progress',
      `Task ${source.taskId} is already being moved or resumed, or Dispatch ${params.dispatch} is no longer its current attempt. No effects were applied.`,
      { effectsApplied: false }
    )
  }
  const leases = federationLeases(runtime)
  leases?.resolve(params.dispatch, { kind: 'moving' })
  try {
    if (kind === 'moving') {
      await sealSource(runtime, source, params.dispatch, generation, params.force === true)
    }
    if (source.environmentId !== null) {
      // Late reports from the sealed attempt change nothing here; the Task can be retried.
      settleRemoteAttemptHere(db, params.dispatch, 'abandoned')
    }
    const receipt = await startOnTarget(ctx, params, source.taskId, generation, target?.name)
    const moved = dispatchIdOf(receipt)
    finishTaskMove(db, source.taskId, generation, moved)
    leases?.resolve(params.dispatch, { kind: 'replaced', replacementDispatchId: moved })
    return {
      moved: true,
      from: params.dispatch,
      dispatchId: moved,
      to: params.to,
      generation,
      receipt
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    failTaskMove(db, source.taskId, generation, message, null)
    throw error
  }
}

type MoveSource = { taskId: string; environmentId: string | null; conversationId: string | null }

function describeSource(runtime: OrcaRuntimeService, dispatchId: string): MoveSource {
  const db = runtime.getOrchestrationDb()
  const remote = getRemoteDispatch(db, dispatchId)
  if (remote) {
    return {
      taskId: remote.task_id,
      environmentId: remote.environment_id,
      conversationId: remote.conversation_id
    }
  }
  const local = db.getDispatchContextById(dispatchId)
  if (!local) {
    throw new OrchestrationError('dispatch_not_found', `Dispatch ${dispatchId} was not found.`)
  }
  return { taskId: local.task_id, environmentId: null, conversationId: null }
}

async function sealSource(
  runtime: OrcaRuntimeService,
  source: MoveSource,
  dispatchId: string,
  generation: number,
  force: boolean
): Promise<void> {
  const db = runtime.getOrchestrationDb()
  if (source.conversationId === null) {
    await sealWorkerForMove(runtime, dispatchId, generation, force)
    return
  }
  const link = getRemoteRunLink(db, source.conversationId)
  if (!link) {
    throw new OrchestrationError(
      'remote_link_closed',
      "The worker's server link is closed. No effects were applied.",
      {
        effectsApplied: false
      }
    )
  }
  await callRemoteOwnedServer(runtime, link, {
    method: 'orchestration.sessionArchiveSeal',
    params: { dispatch: dispatchId, generation, force },
    timeoutMs: SEAL_TIMEOUT_MS,
    whileLink: ['open']
  })
}

function currentDispatchOf(runtime: OrcaRuntimeService, source: MoveSource): string {
  const db = runtime.getOrchestrationDb()
  const id =
    source.environmentId !== null
      ? getLiveRemotePlacement(db, source.taskId)?.dispatch_id
      : db.getDispatchContext(source.taskId)?.id
  if (!id) {
    throw new OrchestrationError(
      'dispatch_not_found',
      `Task ${source.taskId} has no attempt to move.`
    )
  }
  return id
}

async function startOnTarget(
  ctx: WorkerMoveCaller,
  params: MoveParams,
  taskId: string,
  generation: number,
  targetName: string | undefined
): Promise<unknown> {
  const start = WorkerStartParams.parse({
    from: params.from,
    // The Task's own Run, so a resume nobody typed still binds where the Task lives.
    run: ctx.runtime.getOrchestrationDb().getTask(taskId)?.run_id,
    task: taskId,
    retryOf: params.dispatch,
    // The target makes the worktree from the archive; new-top-level is what a server accepts first.
    worktree: 'new-top-level',
    ...(params.repo ? { repo: params.repo } : {}),
    ...(targetName ? { on: targetName } : {}),
    resumeFrom: { taskId, dispatchId: params.dispatch, generation }
  })
  return targetName
    ? startRemoteOwnedWorker(ctx.runtime, start, ctx, randomUUID())
    : startWorker(start, ctx)
}

function dispatchIdOf(receipt: unknown): string {
  const id =
    receipt && typeof receipt === 'object' && 'dispatchId' in receipt
      ? receipt.dispatchId
      : undefined
  if (typeof id !== 'string' || id === '') {
    throw new OrchestrationError(
      'operation_unknown',
      'The target answered without naming the worker it started; check worker-list before moving again.'
    )
  }
  return id
}
