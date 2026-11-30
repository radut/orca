import type { z } from 'zod'
import type { OrcaRuntimeService } from '../../../../../orca-runtime'
import type { RpcContext } from '../../../../core'
import { WorkerStartParams } from '../../../../../../../shared/rpc-contract/orchestration/orchestration-worker-start-params'
import { WorkerMoveParams } from '../../../../../../../shared/rpc-contract/orchestration/orchestration-worker-move-params'
import { OrchestrationError } from '../../../../../orchestration/orchestration-error'
import { runLifecycleWriteTransaction } from '../../../../../orchestration/db/lifecycle-write-transaction-runner'
import { getRemoteDispatch } from '../../../../../orchestration/db/remote-owned/remote-dispatch-records'
import {
  getRemoteRunLink,
  openRemoteRunLink
} from '../../../../../orchestration/db/remote-owned/remote-run-links'
import type { OrchestrationWorkerServer } from '../../../../../orchestration/federation/environment-transport'
import { getLiveRemotePlacement } from '../../../../../orchestration/db/remote-owned/remote-placement-hold'
import { settleRemoteAttemptHere } from '../../../../../orchestration/db/remote-owned/remote-placements'
import {
  beginTaskMove,
  continueTaskMove,
  failTaskMove,
  finishTaskMove,
  getTaskMoveGeneration,
  reclaimOrphanedTaskMove,
  setTaskMovePhase,
  type TaskMoveGenerationRow
} from '../../../../../orchestration/db/session-archive/session-archive-records'
import { callRemoteOwnedServer } from '../../../../../orchestration/federation/remote-owned/remote-owned-calls'
import { startRemoteOwnedWorker } from '../../../../../orchestration/federation/remote-owned/remote-owned-start'
import { defineOrchestrationMethod } from '../../access/orchestration-method-access'
import { startWorker } from '../worker-start-method'
import { sealWorkerForMove } from './worker-session-seal'
import { claimLease, federationLeases } from './worker-move-leases'
import {
  ARCHIVE_HERE,
  archiveHolder,
  relayLatestTurn,
  type ArchiveHost
} from './session-archive-relay'
import { noticeWorkerMoved } from './worker-move-notice'

// Tasks this process is moving now; a row left moving by a restarted process is reclaimed.
const movesInFlight = new Set<string>()

/** `here` places the worker on this Orca, the coordinator. */
export const MOVE_TO_HERE = 'here'
const SEAL_TIMEOUT_MS = 180_000

type MoveParams = z.infer<typeof WorkerMoveParams>
export type WorkerMoveCaller = Pick<
  RpcContext,
  'runtime' | 'orchestrationMutation' | 'orchestrationCompatibilityEvidence' | 'orchestrationCaller'
>

export const ORCHESTRATION_WORKER_MOVE_METHODS = [
  defineOrchestrationMethod({
    name: 'orchestration.workerMove',
    // Runs on the coordinator: it seals the worker where it runs and starts it elsewhere.
    access: { kind: 'localOnly', targets: { dispatch: 'dispatch' } },
    permission: 'workspace',
    params: WorkerMoveParams,
    handler: (params, ctx) => moveWorker(params, ctx, 'moving')
  })
]

type MoveSource = { taskId: string; environmentId: string | null; conversationId: string | null }

/**
 * Moves a worker at a turn boundary, or resumes a lost one (`resuming`): seal it where it runs
 * (stop, archive its last turn, fence), copy the turn to the target when they share no archive,
 * then start a retry of its Task there that restores the turn and resumes the conversation. Each
 * phase is recorded, so a failed move sent again continues where it stopped; the Task's move
 * generation and the lease's operation id keep two moves, or a move and a resume, apart.
 */
export async function moveWorker(
  params: MoveParams,
  ctx: WorkerMoveCaller,
  kind: 'moving' | 'resuming'
): Promise<unknown> {
  const { runtime } = ctx
  const source = describeSource(runtime, params.dispatch)
  const target =
    params.to === MOVE_TO_HERE ? null : await runtime.resolveOrchestrationWorkerServer(params.to)
  const targetKey = target?.environmentId ?? MOVE_TO_HERE
  if ((target?.environmentId ?? null) === source.environmentId) {
    throw new OrchestrationError(
      'invalid_argument',
      `Dispatch ${params.dispatch} already runs on ${params.to}. No effects were applied.`,
      { effectsApplied: false }
    )
  }
  const move = takeMove(runtime, source, params.dispatch, kind, targetKey)
  movesInFlight.add(source.taskId)
  try {
    return await runMove(ctx, params, kind, { source, target, move })
  } finally {
    movesInFlight.delete(source.taskId)
  }
}

async function runMove(
  ctx: WorkerMoveCaller,
  params: MoveParams,
  kind: 'moving' | 'resuming',
  plan: {
    source: MoveSource
    target: OrchestrationWorkerServer | null
    move: TaskMoveGenerationRow
  }
): Promise<unknown> {
  const { runtime } = ctx
  const db = runtime.getOrchestrationDb()
  const { source, target, move } = plan
  const leases = federationLeases(runtime)
  const operationId = move.operation_id ?? ''
  const at = () => new Date().toISOString()
  if (!claimLease(leases, params.dispatch, { kind: 'moving', operationId, at: at() })) {
    failTaskMove(
      db,
      source.taskId,
      move.generation,
      'The lease was settled by another request.',
      null
    )
    throw new OrchestrationError(
      'move_in_progress',
      `Dispatch ${params.dispatch} was already resolved by another request. No effects were applied.`,
      { effectsApplied: false }
    )
  }
  try {
    if (move.phase === 'sealing') {
      await sealSource(runtime, source, params.dispatch, move.generation, params.force === true)
      setTaskMovePhase(db, source.taskId, move.generation, 'sealed')
    }
    if (source.environmentId !== null) {
      // Late reports from the sealed attempt change nothing here; the Task can be retried.
      settleRemoteAttemptHere(db, params.dispatch, 'abandoned')
    }
    const ref = { taskId: source.taskId, dispatchId: params.dispatch }
    const to = target ? serverHost(runtime, source.taskId, target) : ARCHIVE_HERE
    // A lost host cannot serve its archive: the target's or this Orca's shared copy stands in.
    const from =
      kind === 'resuming'
        ? await archiveHolder(runtime, ref, [to, ARCHIVE_HERE])
        : sourceHost(runtime, source)
    await relayLatestTurn(runtime, ref, from, to)
    setTaskMovePhase(db, source.taskId, move.generation, 'starting')
    const receipt = await startOnTarget(ctx, params, source.taskId, move, target?.name)
    const moved = dispatchIdOf(receipt)
    finishTaskMove(db, source.taskId, move.generation, moved)
    claimLease(
      leases,
      params.dispatch,
      { kind: 'replaced', replacementDispatchId: moved, at: at() },
      operationId
    )
    noticeWorkerMoved(runtime, {
      taskId: source.taskId,
      from: params.dispatch,
      to: moved,
      target: target?.name ?? MOVE_TO_HERE,
      kind,
      generation: move.generation
    })
    return { moved: true, from: params.dispatch, dispatchId: moved, to: params.to, receipt }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    failTaskMove(db, source.taskId, move.generation, message, null)
    throw error
  }
}

/** Begins this move, or takes up the failed one of the same Dispatch where it stopped. */
function takeMove(
  runtime: OrcaRuntimeService,
  source: MoveSource,
  dispatchId: string,
  kind: 'moving' | 'resuming',
  target: string
): TaskMoveGenerationRow {
  const db = runtime.getOrchestrationDb()
  const taken = runLifecycleWriteTransaction(db.db, 'take_task_move', () => {
    if (!movesInFlight.has(source.taskId)) {
      reclaimOrphanedTaskMove(db, source.taskId)
    }
    const prior = getTaskMoveGeneration(db, source.taskId)
    if (prior?.state === 'failed' && prior.current_dispatch_id === dispatchId && prior.phase) {
      return continueTaskMove(db, source.taskId, dispatchId, target)
    }
    return currentDispatchOf(runtime, source) === dispatchId
      ? beginTaskMove(db, source.taskId, dispatchId, kind, target)
      : null
  })
  if (!taken) {
    const prior = getTaskMoveGeneration(db, source.taskId)
    const why =
      prior?.phase === 'starting' && prior.target !== target
        ? `its start on ${prior.target} may have run; move it to that target again to finish it`
        : 'it is being moved or resumed, or this is no longer its current attempt'
    throw new OrchestrationError(
      'move_in_progress',
      `Task ${source.taskId} cannot move from Dispatch ${dispatchId}: ${why}. No effects were applied.`,
      { effectsApplied: false }
    )
  }
  return taken
}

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

/** The worker's own server, through the link its Run placed it with. */
function sourceHost(runtime: OrcaRuntimeService, source: MoveSource): ArchiveHost {
  const link = source.conversationId
    ? getRemoteRunLink(runtime.getOrchestrationDb(), source.conversationId)
    : undefined
  return link ? { kind: 'server', link } : ARCHIVE_HERE
}

/** The target, through the Task's Run's link to it: the start that follows uses the same link. */
function serverHost(
  runtime: OrcaRuntimeService,
  taskId: string,
  server: OrchestrationWorkerServer
): ArchiveHost {
  const db = runtime.getOrchestrationDb()
  const runId = db.getTask(taskId)?.run_id
  if (!runId) {
    throw new OrchestrationError('task_not_found', `Task ${taskId} was not found.`)
  }
  const link = openRemoteRunLink(db, runId, server, (handle, type) =>
    runtime.notifyMessageArrived(handle, type)
  )
  return { kind: 'server', link }
}

function currentDispatchOf(runtime: OrcaRuntimeService, source: MoveSource): string | null {
  const db = runtime.getOrchestrationDb()
  return source.environmentId !== null
    ? (getLiveRemotePlacement(db, source.taskId)?.dispatch_id ?? null)
    : (db.getDispatchContext(source.taskId)?.id ?? null)
}

async function sealSource(
  runtime: OrcaRuntimeService,
  source: MoveSource,
  dispatchId: string,
  generation: number,
  force: boolean
): Promise<void> {
  if (source.conversationId === null) {
    await sealWorkerForMove(runtime, dispatchId, generation, force)
    return
  }
  const link = getRemoteRunLink(runtime.getOrchestrationDb(), source.conversationId)
  if (!link) {
    throw new OrchestrationError(
      'remote_link_closed',
      "The worker's server link is closed. No effects were applied.",
      { effectsApplied: false }
    )
  }
  await callRemoteOwnedServer(runtime, link, {
    method: 'orchestration.sessionArchiveSeal',
    params: { dispatch: dispatchId, generation, force },
    timeoutMs: SEAL_TIMEOUT_MS,
    whileLink: ['open']
  })
}

async function startOnTarget(
  ctx: WorkerMoveCaller,
  params: MoveParams,
  taskId: string,
  move: TaskMoveGenerationRow,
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
    resumeFrom: { taskId, dispatchId: params.dispatch, generation: move.generation }
  })
  // The recorded key makes a start sent again after an uncertain answer find the first one.
  if (targetName) {
    return startRemoteOwnedWorker(ctx.runtime, start, ctx, move.request_key ?? undefined)
  }
  // A start here sent before an earlier try of this move failed is its result, not a second one.
  const earlier = ctx.runtime.getOrchestrationDb().getDispatchContext(taskId)
  return earlier && earlier.retry_of_dispatch_id === params.dispatch
    ? { dispatchId: earlier.id, reconciled: true }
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
      'The target answered without naming the worker it started; send the move again to reconcile it.'
    )
  }
  return id
}
