// Reviews the turn trigger may have missed: a push through the relay and a worker's done report ask
// the owning host to review now, unless a review of that work arrived meanwhile.
import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import type { ReviewTrigger } from '../../../shared/review-bot/review-bot-report'
import { COORDINATOR_HOST_ID } from '../../../shared/orchestration/hosts/host-registry-contract'
import { HostReviewStartSchema } from '../../../shared/rpc-contract/review-bot/review-bot-params'
import type { HostReviewStart } from '../../../shared/rpc-contract/review-bot/review-bot-params'
import {
  listReviewWorkspaces,
  readReviewMeta,
  writeReviewMeta,
  type ReviewWorkspace
} from '../../runtime/orchestration/db/review-bot/review-ledger-store'
import { listReviewRuns } from '../../runtime/orchestration/db/review-bot/review-run-store'
import { onRelayPush } from '../../model-relay/model-relay-push-events'

const HOST_RUN_TIMEOUT_MS = 60_000
// The turn fence's own review usually lands first; only a missing one triggers another.
const GRACE_MS = 90_000
const DONE_CURSOR_KEY = 'done_sequence'

/** Asks the host that owns the workspace to snapshot it now and review it. */
export async function requestOwnerReview(
  runtime: OrcaRuntimeService,
  workspace: Pick<ReviewWorkspace, 'environmentId' | 'worktreeId' | 'reviewers'>,
  trigger: ReviewTrigger,
  reviewers: readonly string[] = workspace.reviewers
): Promise<HostReviewStart> {
  const request = { worktree: `id:${workspace.worktreeId}`, reviewers: [...reviewers], trigger }
  if (workspace.environmentId === COORDINATOR_HOST_ID) {
    const [{ startHostReview }, { actOnReport }] = await Promise.all([
      import('../host/manual-review'),
      import('./review-report-actions')
    ])
    return startHostReview(runtime, {
      ...request,
      allowHostLogins: true,
      // Its own workspace: the report comes straight back (a worker's also comes by mail; dedupe keeps one).
      onReport: (report) =>
        void actOnReport(runtime, {
          messageId: `local:${report.runId}`,
          report,
          environmentId: COORDINATOR_HOST_ID
        }).catch((error: unknown) =>
          console.warn('[review-bot] acting on a local review failed', report.worktreeId, error)
        )
    })
  }
  return HostReviewStartSchema.parse(
    await runtime.callOrchestrationWorkerServer(
      workspace.environmentId,
      'reviewBot.hostRun',
      request,
      HOST_RUN_TIMEOUT_MS
    )
  )
}

function watchedFor(runtime: OrcaRuntimeService, dispatchId: string): ReviewWorkspace | null {
  return (
    listReviewWorkspaces(runtime.getOrchestrationDb()).find(
      (w) => w.dispatchId === dispatchId && w.optedIn && w.state !== 'waiting_owner'
    ) ?? null
  )
}

/** After the grace period, review unless a review newer than `since` (UTC ms) or of `head` arrived. */
function reviewLater(
  runtime: OrcaRuntimeService,
  dispatchId: string,
  trigger: ReviewTrigger,
  check: { since: number; head?: string },
  paused: () => string | null
): void {
  const timer = setTimeout(() => {
    const workspace = watchedFor(runtime, dispatchId)
    if (!workspace || paused() || (check.head && workspace.lastHead === check.head)) {
      return
    }
    const latest = listReviewRuns(runtime.getOrchestrationDb(), workspace.worktreeId, 1)[0]
    if (latest && Date.parse(`${latest.receivedAt.replace(' ', 'T')}Z`) >= check.since) {
      return
    }
    void requestOwnerReview(runtime, workspace, trigger).catch((error: unknown) =>
      console.warn('[review-bot] a follow-up review could not start', trigger, dispatchId, error)
    )
  }, GRACE_MS)
  timer.unref?.()
}

/** Done reports of watched workers after the cursor; the cursor moves past them. */
function takeDoneReports(runtime: OrcaRuntimeService): string[] {
  const db = runtime.getOrchestrationDb()
  const after = Number(readReviewMeta(db, DONE_CURSOR_KEY) ?? 'NaN')
  if (!Number.isFinite(after)) {
    const top = db.db.prepare('SELECT MAX(sequence) AS top FROM messages').get()
    writeReviewMeta(db, DONE_CURSOR_KEY, String(typeof top?.top === 'number' ? top.top : 0))
    return []
  }
  const rows = db.db
    .prepare(
      `SELECT m.sequence, p.dispatch_id FROM messages m
         JOIN message_dispatch_provenance p ON p.message_id = m.id
        WHERE m.sequence > ? AND m.type = 'worker_done'
          AND m.run_id NOT IN (SELECT run_id FROM peer_runs)
        ORDER BY m.sequence LIMIT 100`
    )
    .all(after)
  const last = rows.at(-1)?.sequence
  if (typeof last === 'number') {
    writeReviewMeta(db, DONE_CURSOR_KEY, String(last))
  }
  return rows.flatMap((row) => (typeof row.dispatch_id === 'string' ? [row.dispatch_id] : []))
}

export function installSecondaryReviewTriggers(
  runtime: OrcaRuntimeService,
  hooks: { paused: () => string | null; onDone: (workspace: ReviewWorkspace) => void }
): { stop: () => void; pollDone: () => void } {
  const { paused } = hooks
  const stopPush = onRelayPush((push) => {
    if (push.dispatchId && watchedFor(runtime, push.dispatchId)) {
      reviewLater(runtime, push.dispatchId, 'push', { since: Date.now(), head: push.head }, paused)
    }
  })
  return {
    stop: stopPush,
    pollDone: () => {
      for (const dispatchId of takeDoneReports(runtime)) {
        const workspace = watchedFor(runtime, dispatchId)
        if (workspace) {
          hooks.onDone(workspace)
          reviewLater(runtime, dispatchId, 'worker_done', { since: Date.now() }, paused)
        }
      }
    }
  }
}
