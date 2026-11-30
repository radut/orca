// Review right after code changes (host side): every worker turn that left a new tree in an opted-in
// workspace is reviewed from its snapshot at once; a newer turn supersedes the running review.
import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import type { AiReviewRunStatus } from '../../../shared/ai-review/ai-review-types'
import type { AiReviewStartResult } from '../../ai-review/ai-review-start'
import type { AiReviewAgentEnv } from '../../ai-review/ai-review-runner'
import type { TurnSnapshot } from '../../runtime/orchestration/workers/session-archive/turn-snapshot-hooks'
import { onTurnSnapshot } from '../../runtime/orchestration/workers/session-archive/turn-snapshot-hooks'
import { REVIEW_BOT_ORIGIN, type ReviewTrigger } from '../../../shared/review-bot/review-bot-report'
import { readTurnFindings, runFindings, type TurnFinding } from './turn-review-findings'
import { deliverTurnFindings, reportTurnReview } from './turn-review-delivery'

// A stuck reviewer must not hold the workspace's next review forever.
const RUN_WAIT_MS = 30 * 60_000

export type TurnReviewJob = {
  snapshot: TurnSnapshot
  worktreeId: string
  reviewers: string[]
  trigger: ReviewTrigger
}

/** The trees each workspace last had reviewed and last had findings delivered for. */
const lastDelivered = new Map<string, string>()
const reportedSkips = new Map<string, string>()
/** Fingerprints last sent per workspace: a finding that comes back is not sent again (the loop guard asks the owner). */
const lastSentFingerprints = new Map<string, Set<string>>()

function withoutRepeats(worktreeId: string, findings: readonly TurnFinding[]): TurnFinding[] {
  const before = lastSentFingerprints.get(worktreeId)
  return findings.map((finding) =>
    before?.has(finding.reported.fingerprint)
      ? { ...finding, stillThere: false, reported: { ...finding.reported, sent: false } }
      : finding
  )
}

function waitForRun(worktreeId: string, runId: string): Promise<AiReviewRunStatus | null> {
  return import('../../ai-review/ai-review-run-registry').then(
    (registry) =>
      new Promise((resolve) => {
        let settled = false
        const finish = (run: AiReviewRunStatus | null): void => {
          if (!settled) {
            settled = true
            clearTimeout(timer)
            unsubscribe()
            resolve(run)
          }
        }
        const timer = setTimeout(() => finish(null), RUN_WAIT_MS)
        const unsubscribe = registry.subscribeAiReviewRuns(worktreeId, (run) => {
          if (run.runId !== runId) {
            // A newer turn superseded this one; that run reports.
            finish(null)
          } else if (run.state !== 'running') {
            finish(run)
          }
        })
        const latest = registry.getLatestAiReviewRun(worktreeId)
        if (latest?.runId === runId && latest.state !== 'running') {
          finish(latest)
        }
      })
  )
}

/** Opted in on this host (the per-workspace setting); null when the workspace is not watched. */
async function autoReviewers(
  runtime: OrcaRuntimeService,
  worktreeId: string
): Promise<string[] | null> {
  const { readAiAutoReview } = await import('../../ai-review/ai-review-runtime-host')
  const state = await readAiAutoReview(runtime, `id:${worktreeId}`)
  return state.enabled && state.reviewers.length > 0 ? state.reviewers : null
}

/** A coordinator's worker reviews on the review grants it was handed, never the host's own logins. */
async function reviewTokenEnv(
  runtime: OrcaRuntimeService,
  dispatchId: string
): Promise<AiReviewAgentEnv | null> {
  const { dispatchReviewPolicy } =
    await import('../../runtime/orchestration/worker-accounts/worker-review-policy-host')
  const policy = dispatchReviewPolicy(runtime.getOrchestrationDb(), dispatchId)
  if (!policy) {
    return null
  }
  return (agentId) =>
    agentId === 'claude' || agentId === 'codex' ? policy.launchEnv(agentId) : undefined
}

export async function runTurnReview(
  runtime: OrcaRuntimeService,
  job: TurnReviewJob
): Promise<void> {
  const { snapshot, worktreeId } = job
  const [{ startAiReview }, { runtimeAiReviewHost }, { AiReviewDiffError }] = await Promise.all([
    import('../../ai-review/ai-review-start'),
    import('../../ai-review/ai-review-runtime-host'),
    import('../../ai-review/ai-review-diff')
  ])
  const host = runtimeAiReviewHost(runtime)
  const agentEnv = await reviewTokenEnv(runtime, snapshot.dispatchId)
  let started: AiReviewStartResult
  try {
    started = await startAiReview(host, {
      worktree: `id:${worktreeId}`,
      range: {
        kind: 'snapshot',
        treeish: snapshot.commit,
        ...(snapshot.baseSha ? { base: snapshot.baseSha } : {})
      },
      reviewers: job.reviewers,
      origin: REVIEW_BOT_ORIGIN,
      supersede: true,
      skipIfSameDiff: true,
      ...(agentEnv ? { agentEnv } : {})
    })
  } catch (error) {
    if (error instanceof AiReviewDiffError) {
      return
    }
    throw error
  }
  if (started.skipped) {
    // The agent's turn changed nothing since findings went to it: the loop guard must hear of it, once.
    if (
      lastDelivered.get(worktreeId) === snapshot.tree &&
      reportedSkips.get(worktreeId) !== snapshot.tree
    ) {
      reportedSkips.set(worktreeId, snapshot.tree)
      reportTurnReview(runtime, job, started.run, { state: 'skipped', findings: [], delivered: 0 })
    }
    return
  }
  const run = await waitForRun(worktreeId, started.run.runId)
  if (!run) {
    return
  }
  const notes = runFindings(host.readNotes(worktreeId), run.runId)
  const findings = withoutRepeats(
    worktreeId,
    await readTurnFindings(snapshot.worktreePath, snapshot.commit, notes)
  )
  const delivered = await deliverTurnFindings(runtime, host, job, findings)
  if (delivered > 0) {
    lastDelivered.set(worktreeId, snapshot.tree)
    reportedSkips.delete(worktreeId)
    lastSentFingerprints.set(
      worktreeId,
      new Set(findings.filter((f) => f.stillThere).map((f) => f.reported.fingerprint))
    )
  }
  reportTurnReview(runtime, job, run, {
    state: run.state === 'done' ? 'done' : 'interrupted',
    findings,
    delivered
  })
}

/** Listens for worker turn fences on this host; returns the unsubscribe. */
export function installTurnReviewTrigger(runtime: OrcaRuntimeService): () => void {
  return onTurnSnapshot((snapshot) => {
    void (async () => {
      const worker = runtime.getOrchestrationDb().getWorkerDispatch(snapshot.dispatchId)
      const worktreeId = worker?.worktree_id
      if (!worktreeId) {
        return
      }
      const reviewers = await autoReviewers(runtime, worktreeId)
      if (!reviewers) {
        return
      }
      await runTurnReview(runtime, { snapshot, worktreeId, reviewers, trigger: 'turn' })
    })().catch((error: unknown) =>
      console.warn('[review-bot] reviewing a worker turn failed', snapshot.dispatchId, error)
    )
  })
}
