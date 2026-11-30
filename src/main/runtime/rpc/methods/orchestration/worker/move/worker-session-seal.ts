import { z } from 'zod'
import type { OrcaRuntimeService } from '../../../../../orca-runtime'
import {
  fenceSessionArchiveDispatch,
  getSessionArchiveDispatch,
  recordSessionArchiveDispatch
} from '../../../../../orchestration/db/session-archive/session-archive-records'
import { readWorkerPresence } from '../../../../../orchestration/db/worker-presence/worker-presence-store'
import { OrchestrationError } from '../../../../../orchestration/orchestration-error'
import { archiveIdle } from '../../../../../orchestration/workers/session-archive/session-archive-writer'
import { archiveTurnAtFence } from '../../../../../orchestration/workers/session-archive/worker-turn-archiving'
import { lazyZodSchema } from '../../../../../../../shared/schema/lazy-zod-schema'
import { defineOrchestrationMethod } from '../../access/orchestration-method-access'
import { stopWorkerAndHelpers } from '../worker-stop'

export const SessionSealParams = lazyZodSchema(() =>
  z.object({
    dispatch: z.string().min(1),
    generation: z.number().int().nonnegative(),
    /** Seal a worker that is in a turn: the turn is cut, and the agent resumes from its last rest. */
    force: z.boolean().optional()
  })
)

export type SessionSealReceipt = {
  dispatchId: string
  generation: number
  turn: number | null
  sealed: true
}

export const SessionSupersedeParams = lazyZodSchema(() =>
  z.object({ dispatch: z.string().min(1), generation: z.number().int().nonnegative() })
)

export const ORCHESTRATION_SESSION_SEAL_METHODS = [
  defineOrchestrationMethod({
    name: 'orchestration.sessionArchiveSupersede',
    access: { kind: 'writes', targets: { dispatch: 'dispatch' } },
    permission: 'workspace',
    params: SessionSupersedeParams,
    handler: (params, { runtime }) =>
      supersedeMovedWorker(runtime, params.dispatch, params.generation)
  }),
  defineOrchestrationMethod({
    name: 'orchestration.sessionArchiveSeal',
    access: { kind: 'writes', targets: { dispatch: 'dispatch' } },
    permission: 'workspace',
    params: SessionSealParams,
    handler: (params, { runtime }) =>
      sealWorkerForMove(runtime, params.dispatch, params.generation, params.force === true)
  })
]

/**
 * The source half of a move, on the host that runs the worker: at a rest, stop the agent, archive
 * the turn it ended on, and fence the Dispatch so this host never archives or resumes it again.
 * Stopping first makes the last archive whole: no new turn can start under it.
 */
export async function sealWorkerForMove(
  runtime: OrcaRuntimeService,
  dispatchId: string,
  generation: number,
  force: boolean
): Promise<SessionSealReceipt> {
  const db = runtime.getOrchestrationDb()
  const dispatch = db.getDispatchContextById(dispatchId)
  if (!dispatch) {
    throw new OrchestrationError('dispatch_not_found', `Dispatch ${dispatchId} was not found.`)
  }
  const recorded = getSessionArchiveDispatch(db, dispatchId)
  if (recorded && (recorded.state === 'superseded' || recorded.generation > generation)) {
    throw new OrchestrationError(
      'consumer_fenced',
      `Dispatch ${dispatchId} was already moved by a later request. No effects were applied.`,
      { effectsApplied: false }
    )
  }
  if (!force && readWorkerPresence(db, dispatchId)?.presence === 'working') {
    throw new OrchestrationError(
      'worker_busy',
      `Dispatch ${dispatchId} is in a turn; it moves at its next rest. Send the move again then, or use --force to cut the turn. No effects were applied.`,
      { effectsApplied: false }
    )
  }
  recordSessionArchiveDispatch(db, dispatchId, dispatch.task_id, generation)
  await stopWorkerAndHelpers(runtime, dispatchId, undefined)
  // A pack the last rest started may still run; the final one starts after it.
  await archiveIdle(dispatchId)
  const archived = await archiveTurnAtFence(
    () => db,
    dispatchId,
    () => true
  )
  if (!archived || (!archived.archived && archived.reason !== 'unchanged')) {
    const why = archived
      ? (archived.error ?? archived.reason)
      : 'no conversation or worktree to carry'
    throw new OrchestrationError(
      'session_archive_failed',
      `Dispatch ${dispatchId} stopped, but its last turn could not be archived (${why}). It can be started again here with worker-start --retry-of.`
    )
  }
  fenceSessionArchiveDispatch(db, dispatchId, 'sealed', generation)
  return {
    dispatchId,
    generation,
    turn: archived.archived
      ? archived.manifest.turn
      : (getSessionArchiveDispatch(db, dispatchId)?.turn ?? null),
    sealed: true
  }
}

/** The home moved this worker's Task on while this host was away: fence it and stop what came back. */
export async function supersedeMovedWorker(
  runtime: OrcaRuntimeService,
  dispatchId: string,
  generation: number
): Promise<{ dispatchId: string; superseded: boolean }> {
  const db = runtime.getOrchestrationDb()
  const dispatch = db.getDispatchContextById(dispatchId)
  if (!dispatch) {
    return { dispatchId, superseded: false }
  }
  if (!getSessionArchiveDispatch(db, dispatchId)) {
    recordSessionArchiveDispatch(db, dispatchId, dispatch.task_id, 0)
  }
  const superseded = fenceSessionArchiveDispatch(db, dispatchId, 'superseded', generation)
  if (superseded) {
    await stopWorkerAndHelpers(runtime, dispatchId, undefined)
  }
  return { dispatchId, superseded }
}
