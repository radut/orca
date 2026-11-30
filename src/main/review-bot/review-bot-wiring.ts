// Connects the review bot on every Orca: as a worker host it reviews each opted-in worker turn; as a
// coordinator it runs the ledger and hands review policies to the workers it starts on paired hosts.
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import {
  installWorkerAutoReview,
  onWorkerReviewPolicyChange
} from '../runtime/orchestration/worker-accounts/worker-review-policy-host'
import { installWorkerReviewPolicySource } from '../runtime/orchestration/worker-accounts/worker-review-grants'
import { getReviewWorkspace } from '../runtime/orchestration/db/review-bot/review-ledger-store'
import { installTurnReviewTrigger } from './host/turn-review-trigger'
import { reviewerChoice } from './coordinator/review-bot-effects'
import { startReviewBotService } from './coordinator/review-bot-service'

/** A start is opted in when the workspace it starts from is watched here; its worker inherits. */
function startPolicySource(runtime: OrcaRuntimeService): void {
  installWorkerReviewPolicySource(async (start) => {
    const selector = start.worktree?.trim()
    if (!selector) {
      return null
    }
    const worktreeId = selector.startsWith('id:') ? selector.slice(3) : selector
    const watched = getReviewWorkspace(runtime.getOrchestrationDb(), worktreeId)
    return watched?.optedIn && watched.state !== 'waiting_owner'
      ? reviewerChoice(watched.reviewers)
      : null
  })
}

function hostSide(runtime: OrcaRuntimeService): void {
  // The coordinator's policy reaches this host's per-workspace setting, the trigger's one source.
  installWorkerAutoReview(async (worktreeId, reviewers) => {
    const { writeAiAutoReview } = await import('../ai-review/ai-review-runtime-host')
    await writeAiAutoReview(
      runtime,
      `id:${worktreeId}`,
      reviewers ? { enabled: true, reviewers: [...reviewers] } : { enabled: false }
    )
  })
  // An opt-out or a changed policy stops a review running under the old one.
  onWorkerReviewPolicyChange((change) => {
    if (!change.worktreeId) {
      return
    }
    const worktreeId = change.worktreeId
    void import('../ai-review/ai-review-run-registry').then((registry) => {
      const running = registry.getLatestAiReviewRun(worktreeId)
      if (running?.state === 'running') {
        registry.cancelAiReviewRun(running.runId)
      }
    })
  })
  installTurnReviewTrigger(runtime)
}

export function wireReviewBot(runtime: OrcaRuntimeService): void {
  hostSide(runtime)
  startPolicySource(runtime)
  startReviewBotService(runtime)
}
