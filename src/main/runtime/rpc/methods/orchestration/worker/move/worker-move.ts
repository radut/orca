import type { z } from 'zod'
import type { OrcaRuntimeService } from '../../../../../orca-runtime'
import type { RpcContext } from '../../../../core'
import { WorkerStartParams } from '../../../../../../../shared/rpc-contract/orchestration/orchestration-worker-start-params'
import {
  WorkerMoveParams,
  WorkerMoveTargetsParams
} from '../../../../../../../shared/rpc-contract/orchestration/orchestration-worker-move-params'
import { OrchestrationError } from '../../../../../orchestration/orchestration-error'
import { getRemoteDispatch } from '../../../../../orchestration/db/remote-owned/remote-dispatch-records'
import { getRemoteRunLink } from '../../../../../orchestration/db/remote-owned/remote-run-links'
import type { OrchestrationWorkerServer } from '../../../../../orchestration/federation/environment-transport'
import { settleRemoteAttemptHere } from '../../../../../orchestration/db/remote-owned/remote-placements'
import {
  failTaskMove,
  finishTaskMove,
  setTaskMovePhase,
  type TaskMoveGenerationRow
} from '../../../../../orchestration/db/session-archive/session-archive-records'
import { callRemoteOwnedServer } from '../../../../../orchestration/federation/remote-owned/remote-owned-calls'
import { startRemoteOwnedWorker } from '../../../../../orchestration/federation/remote-owned/remote-owned-start'
import { defineOrchestrationMethod } from '../../access/orchestration-method-access'
import { isPersonCaller } from '../../access/worker-approval-access'
import { startWorker } from '../worker-start-method'
import { sealWorkerForMove } from './worker-session-seal'
import {
  describeSource,
  movesInFlight,
  serverHost,
  sourceHost,
  takeMove,
  type MoveSource
} from './worker-move-plan'
import { claimLease, federationLeases } from './worker-move-leases'
import { ARCHIVE_HERE, archiveHolder, relayLatestTurn } from './session-archive-relay'
import { noticeWorkerMoved } from './worker-move-notice'
import { reattachAfterMove } from './worker-move-attachments'
import { noteWorkerPlacedByMove, noteWorkerSuperseded } from './worker-superseded-hooks'

/** `here` places the worker on this Orca, the coordinator. */
export const MOVE_TO_HERE = 'here'
const SEAL_TIMEOUT_MS = 180_000
const LOST_PROBE_MS = 10_000

type MoveParams = z.infer<typeof WorkerMoveParams>
export type WorkerMoveCaller = Pick<
  RpcContext,
  'runtime' | 'orchestrationMutation' | 'orchestrationCompatibilityEvidence' | 'orchestrationCaller'
> &
  Partial<Pick<RpcContext, 'caller' | 'clientKind' | 'clientCapabilities'>>

export const ORCHESTRATION_WORKER_MOVE_METHODS = [
  defineOrchestrationMethod({
    name: 'orchestration.workerMove',
    // Runs on the coordinator: it seals the worker where it runs and starts it elsewhere.
    access: { kind: 'localOnly', targets: { dispatch: 'dispatch' } },
    permission: 'workspace',
    params: WorkerMoveParams,
    handler: async (params, ctx) => {
      if (params.lost) {
        await requireLostSource(ctx, params.dispatch)
      }
      return moveWorker(params, ctx, params.lost ? 'resuming' : 'moving')
    }
  }),
  defineOrchestrationMethod({
    name: 'orchestration.workerMoveTargets',
    access: { kind: 'localOnly', targets: {} },
    permission: 'workspace',
    params: WorkerMoveTargetsParams,
    handler: async (_params, { runtime }) => {
      const servers = await runtime.listOrchestrationWorkerServers().catch(() => [])
      return {
        targets: [
          { id: MOVE_TO_HERE, name: null },
          ...servers.map((server) => ({ id: server.environmentId, name: server.name }))
        ]
      }
    }
  })
]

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
    if (source.conversationId) {
      // What the old attempt was given ends before the new one starts (its push branch frees up).
      noteWorkerSuperseded(db, {
        conversationId: source.conversationId,
        dispatchId: params.dispatch
      })
    }
    const ref = { taskId: source.taskId, dispatchId: params.dispatch }
    const to = target ? serverHost(runtime, source.taskId, target) : ARCHIVE_HERE
    // A lost host cannot serve its archive: the target's or this Orca's shared copy stands in.
    const from =
      kind === 'resuming'
        ? await archiveHolder(runtime, ref, [to, ARCHIVE_HERE])
        : sourceHost(runtime, source)
    const relayed = await relayLatestTurn(runtime, ref, from, to)
    setTaskMovePhase(db, source.taskId, move.generation, 'starting')
    const receipt = await startOnTarget(ctx, params, source.taskId, move, target?.name)
    const moved = dispatchIdOf(receipt)
    finishTaskMove(db, source.taskId, move.generation, moved)
    if (to.kind === 'server') {
      noteWorkerPlacedByMove(db, {
        conversationId: to.link.conversation_id,
        dispatchId: moved,
        branch: restoredBranchOf(receipt)
      })
    }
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
      source: sourceName(runtime, source),
      kind,
      generation: move.generation,
      turn: relayed.turn
    })
    reattachAfterMove(ctx, params, move, moved)
    return { moved: true, from: params.dispatch, dispatchId: moved, to: params.to, receipt }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    failTaskMove(db, source.taskId, move.generation, message, null)
    throw error
  }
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

/** The server the worker ran on, by the name its Run's link recorded; this computer when local. */
function sourceName(runtime: OrcaRuntimeService, source: MoveSource): string {
  const link = source.conversationId
    ? getRemoteRunLink(runtime.getOrchestrationDb(), source.conversationId)
    : undefined
  return link?.server_name ?? source.environmentId ?? MOVE_TO_HERE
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
  // Only while this move is past its seal and the retry it made is still live.
  return move.phase === 'starting' &&
    earlier?.retry_of_dispatch_id === params.dispatch &&
    (earlier.status === 'pending' || earlier.status === 'dispatched')
    ? { dispatchId: earlier.id, reconciled: true }
    : startWorker(start, ctx)
}

function restoredBranchOf(receipt: unknown): string | null {
  const branch =
    receipt && typeof receipt === 'object' && 'restoredBranch' in receipt
      ? receipt.restoredBranch
      : null
  return typeof branch === 'string' ? branch : null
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

/**
 * `--lost` skips the seal, so silence alone never allows it: the lease must already say lost (with
 * evidence, or a person's confirmation), or a person asks and the server does not answer. Otherwise
 * a network blip could leave the agent running on the old host beside the resumed one.
 */
async function requireLostSource(ctx: WorkerMoveCaller, dispatchId: string): Promise<void> {
  const { runtime } = ctx
  const record = getRemoteDispatch(runtime.getOrchestrationDb(), dispatchId)
  if (!record) {
    throw new OrchestrationError(
      'invalid_argument',
      `Dispatch ${dispatchId} runs on this computer; move it without --lost. No effects were applied.`,
      { effectsApplied: false }
    )
  }
  if (federationLeases(runtime)?.getDispatchLease(dispatchId)?.state === 'lost') {
    return
  }
  if (!isPersonCaller(ctx)) {
    throw new OrchestrationError(
      'permission_denied',
      `Dispatch ${dispatchId} is not known lost; only a person may resume it with --lost. No effects were applied.`,
      { effectsApplied: false }
    )
  }
  const answered = await runtime
    .callOrchestrationWorkerServer(record.environment_id, 'status.get', undefined, LOST_PROBE_MS)
    .then(
      () => true,
      () => false
    )
  if (answered) {
    throw new OrchestrationError(
      'invalid_argument',
      `The server running Dispatch ${dispatchId} still answers; move it without --lost so it is stopped first. No effects were applied.`,
      { effectsApplied: false }
    )
  }
  console.info('[orchestration] a person confirmed a lost worker for resume', dispatchId)
}
