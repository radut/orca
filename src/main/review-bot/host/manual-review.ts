// A review asked for by the coordinator (manual, a push, a done worker): the host snapshots the
// workspace as it is now and runs the same pipeline a turn fence does.
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import type {
  ReviewFindingsReport,
  ReviewTrigger
} from '../../../shared/review-bot/review-bot-report'
import { OrchestrationError } from '../../runtime/orchestration/orchestration-error'
import type { HostReviewStart } from '../../../shared/rpc-contract/review-bot/review-bot-params'
import {
  captureWorktree,
  type PackedRepo
} from '../../runtime/orchestration/workers/session-archive/session-archive-git'
import { turnSnapshotOf } from '../../runtime/orchestration/workers/session-archive/turn-snapshot-capture'
import { runTurnReview } from './turn-review-trigger'

/** The newest live worker in this worktree, whose agent gets the findings. */
function workerOf(
  runtime: OrcaRuntimeService,
  worktreeId: string
): { id: string; taskId: string } | null {
  const row = runtime
    .getOrchestrationDb()
    .db.prepare(
      `SELECT d.id, d.task_id FROM worker_dispatches w JOIN dispatch_contexts d ON d.id = w.dispatch_id
        WHERE w.worktree_id = ? AND d.status IN ('pending', 'dispatched')
        ORDER BY d.rowid DESC LIMIT 1`
    )
    .get(worktreeId)
  return typeof row?.id === 'string' && typeof row.task_id === 'string'
    ? { id: row.id, taskId: row.task_id }
    : null
}

export async function startHostReview(
  runtime: OrcaRuntimeService,
  input: {
    worktree: string
    reviewers: string[]
    trigger: ReviewTrigger
    base?: string
    /** Only the coordinator reviewing its own workspace may use its own logins. */
    allowHostLogins?: boolean
    onReport?: (report: ReviewFindingsReport) => void
  }
): Promise<HostReviewStart> {
  const target = await runtime.resolveAiReviewTarget(input.worktree)
  const worker = workerOf(runtime, target.worktreeId)
  if (!worker && !input.allowHostLogins) {
    // A fleet host holds no logins: its reviews run on a worker's review grant.
    throw new OrchestrationError(
      'invalid_argument',
      'No worker runs in this workspace on its host, so there is no review grant to run on.'
    )
  }
  const staging = await mkdtemp(join(tmpdir(), 'orca-review-snapshot-'))
  let repo: PackedRepo
  try {
    repo = await captureWorktree(target.cwd, staging, input.base ?? null)
  } finally {
    await rm(staging, { recursive: true, force: true })
  }
  const snapshot = turnSnapshotOf(repo, {
    dispatchId: worker?.id ?? '',
    taskId: worker?.taskId ?? '',
    worktreePath: target.cwd
  })
  void runTurnReview(runtime, {
    snapshot,
    worktreeId: target.worktreeId,
    reviewers: input.reviewers,
    trigger: input.trigger,
    ...(input.onReport ? { onReport: input.onReport } : {})
  }).catch((error: unknown) =>
    console.warn('[review-bot] a requested review failed', target.worktreeId, error)
  )
  return {
    worktreeId: target.worktreeId,
    head: snapshot.head,
    commit: snapshot.commit,
    tree: snapshot.tree
  }
}
