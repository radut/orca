// Which host owns a workspace the owner names: one on this coordinator by selector, or a worker's
// (here or on a paired host) by its Dispatch.
import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import { OrchestrationError } from '../../runtime/orchestration/orchestration-error'
import { COORDINATOR_HOST_ID } from '../../../shared/orchestration/hosts/host-registry-contract'

export type ReviewWorkspaceTarget = {
  environmentId: string
  worktreeId: string
  dispatchId: string | null
}

function liveLocalWorker(runtime: OrcaRuntimeService, worktreeId: string): string | null {
  const row = runtime
    .getOrchestrationDb()
    .db.prepare(
      `SELECT d.id FROM worker_dispatches w JOIN dispatch_contexts d ON d.id = w.dispatch_id
        WHERE w.worktree_id = ? AND d.status IN ('pending', 'dispatched')
        ORDER BY d.rowid DESC LIMIT 1`
    )
    .get(worktreeId)
  return typeof row?.id === 'string' ? row.id : null
}

export async function resolveReviewWorkspace(
  runtime: OrcaRuntimeService,
  input: { worktree?: string; dispatch?: string }
): Promise<ReviewWorkspaceTarget> {
  if (Boolean(input.worktree) === Boolean(input.dispatch)) {
    throw new OrchestrationError(
      'invalid_argument',
      'Name the workspace with exactly one of --worktree or --dispatch.'
    )
  }
  if (input.worktree) {
    const target = await runtime.resolveAiReviewTarget(input.worktree)
    return {
      environmentId: COORDINATOR_HOST_ID,
      worktreeId: target.worktreeId,
      dispatchId: liveLocalWorker(runtime, target.worktreeId)
    }
  }
  const dispatchId = input.dispatch ?? ''
  const db = runtime.getOrchestrationDb()
  const remote = db.db
    .prepare('SELECT environment_id, worktree_id FROM remote_dispatches WHERE dispatch_id = ?')
    .get(dispatchId)
  if (typeof remote?.environment_id === 'string') {
    if (typeof remote.worktree_id !== 'string') {
      throw new OrchestrationError(
        'invalid_argument',
        `Worker ${dispatchId} has no workspace on its host yet. Try again once it started.`
      )
    }
    return { environmentId: remote.environment_id, worktreeId: remote.worktree_id, dispatchId }
  }
  const local = db.getWorkerDispatch(dispatchId)
  if (!local?.worktree_id) {
    throw new OrchestrationError(
      'dispatch_not_found',
      `No worker ${dispatchId} with a workspace here.`
    )
  }
  return { environmentId: COORDINATOR_HOST_ID, worktreeId: local.worktree_id, dispatchId }
}
