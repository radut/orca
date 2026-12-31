import { installWorkerAutoReview } from '../runtime/orchestration/worker-accounts/worker-review-policy-host'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { writeAiAutoReview } from '../runtime/rpc/methods/source-control/reviews/ai-review-runtime-host'

/**
 * Lets a coordinator's review policy switch a worker workspace's automatic review on (with its
 * reviewers) or off, through the same per-workspace opt-in the app and `review.autoReview.set` use.
 * Nothing changes until a policy arrives: without one, automatic review stays off.
 */
export function installAiReviewWorkerAutoReview(runtime: OrcaRuntimeService): () => void {
  installWorkerAutoReview(async (worktreeId, reviewers) => {
    await writeAiAutoReview(
      runtime,
      `id:${worktreeId}`,
      reviewers && reviewers.length > 0
        ? { enabled: true, reviewers: [...reviewers] }
        : { enabled: false }
    )
  })
  return () => installWorkerAutoReview(null)
}
