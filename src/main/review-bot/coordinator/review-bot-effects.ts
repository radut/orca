// What the coordinator's review bot does outside its ledger: turn a workspace's review on or off on the
// host that owns it, tell the owner (banner + phone), and hand news to the review bot's chat.
import { randomUUID } from 'node:crypto'
import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import { COORDINATOR_HOST_ID } from '../../../shared/orchestration/hosts/host-registry-contract'
import type { WorkerReviewChoice } from '../../../shared/orchestration/worker-accounts/worker-review-policy'
import type { ReviewWorkspace } from '../../runtime/orchestration/db/review-bot/review-ledger-store'

const HOST_CALL_TIMEOUT_MS = 15_000

/** Reviewer ids with the agent each runs as: claude and codex get review grants, others run their own CLI. */
export function reviewerChoice(ids: readonly string[]): WorkerReviewChoice {
  return {
    reviewers: ids.map((id) => ({
      id,
      agent: id === 'claude' || id === 'codex' ? id : null
    }))
  }
}

/**
 * Turns a workspace's review on (with its reviewers) or off on the host that owns it. A paired host's
 * worker gets it as a review policy (its tokens end at once on off); any other workspace through the
 * per-workspace setting its host's trigger reads.
 */
export async function switchWorkspaceReview(
  runtime: OrcaRuntimeService,
  workspace: Pick<ReviewWorkspace, 'environmentId' | 'worktreeId' | 'dispatchId'>,
  reviewers: readonly string[] | null,
  reason?: string
): Promise<void> {
  if (workspace.environmentId !== COORDINATOR_HOST_ID && workspace.dispatchId) {
    const { setRemoteWorkerReviewPolicy } =
      await import('../../runtime/orchestration/worker-accounts/worker-review-policy-change')
    await setRemoteWorkerReviewPolicy(
      runtime,
      workspace.dispatchId,
      reviewers ? reviewerChoice(reviewers) : null
    )
    return
  }
  const change = reviewers
    ? { enabled: true, reviewers: [...reviewers] }
    : { enabled: false, ...(reason ? { reason } : {}) }
  const worktree = `id:${workspace.worktreeId}`
  if (workspace.environmentId === COORDINATOR_HOST_ID) {
    const { writeAiAutoReview } = await import('../../ai-review/ai-review-runtime-host')
    await writeAiAutoReview(runtime, worktree, change)
    return
  }
  await runtime.callOrchestrationWorkerServer(
    workspace.environmentId,
    'review.autoReview.set',
    { worktree, ...change },
    HOST_CALL_TIMEOUT_MS
  )
}

export function noticeOwner(
  runtime: OrcaRuntimeService,
  notice: { id: string; title: string; body: string; worktreeId?: string }
): void {
  try {
    runtime.dispatchOwnerNotice(notice, runtime.requireStore().getSettings().notifications)
  } catch (error) {
    console.warn('[review-bot] the owner notice failed', notice.id, error)
  }
}

/**
 * Mail to the review bot as `orca orchestration send --to bot:<name>` would send it, dispatched in
 * process: a handoff starts its triage turn, a status only informs it. False when it was refused.
 */
export async function mailReviewBot(
  runtime: OrcaRuntimeService,
  botName: string,
  mail: { subject: string; body: string; type: 'status' | 'handoff' }
): Promise<boolean> {
  const [{ RpcDispatcher }, { DEFAULT_RPC_DISPATCH_CONFIG }] = await Promise.all([
    import('../../runtime/rpc/dispatcher'),
    import('../../runtime/rpc/methods/eager-rpc-method-registry')
  ])
  const dispatcher = new RpcDispatcher({ runtime, ...DEFAULT_RPC_DISPATCH_CONFIG })
  const response = await dispatcher.dispatch(
    {
      id: randomUUID(),
      authToken: 'review-bot',
      method: 'orchestration.send',
      params: { to: `bot:${botName}`, from: 'review-bot', ...mail }
    },
    // As an agent's `orca` call: the review bot is automation on this coordinator.
    { caller: { kind: 'local-cli' } }
  )
  if (!response.ok) {
    console.warn('[review-bot] mail to the review bot was refused', botName, response.error)
  }
  return response.ok
}
