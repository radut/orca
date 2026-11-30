import { getAppEnvironment } from '../../../../shared/app-lifecycle/app-environment'
import type { WorkerAccountAgent } from '../../../../shared/orchestration/worker-accounts/worker-account-grant'
import {
  WorkerReviewPolicy,
  type WorkerReviewPolicyValue
} from '../../../../shared/orchestration/worker-accounts/worker-review-policy'
import type { OrchestrationDb } from '../db/orchestration-db'
import { workerAccountGrantLaunchEnv } from './worker-account-grant-store'

type ReviewRow = { review: string | null; peer: string | null }

export type DispatchReviewPolicy = WorkerReviewPolicyValue & {
  /** The env a review run as `agent` starts with: its review grant's relay token, never the
   *  worker's. Refused when the coordinator gave no grant for that agent or it is gone. */
  launchEnv: (agent: WorkerAccountAgent) => Promise<Record<string, string>>
}

/**
 * The review policy the coordinator handed with this Dispatch's start (§7.8), for the host's review
 * runs at the turn fence; null when its workspace is not opted in or the start was not a peer's.
 */
export function dispatchReviewPolicy(
  db: OrchestrationDb,
  dispatchId: string,
  userDataPath: string = getAppEnvironment().getPath('userData')
): DispatchReviewPolicy | null {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the SELECT names exactly these two columns.
  const row = db.db
    .prepare(
      `SELECT CASE WHEN json_valid(w.start_options) THEN json_extract(w.start_options, '$.review') END AS review,
              p.peer_fingerprint AS peer
       FROM worker_dispatches w
       JOIN dispatch_contexts d ON d.id = w.dispatch_id
       LEFT JOIN peer_runs p ON p.run_id = d.run_id
       WHERE w.dispatch_id = ?`
    )
    .get(dispatchId) as ReviewRow | undefined
  const peer = row?.peer
  if (!row?.review || !peer) {
    return null
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(row.review)
  } catch {
    return null
  }
  const policy = WorkerReviewPolicy.safeParse(parsed)
  if (!policy.success) {
    return null
  }
  return {
    ...policy.data,
    launchEnv: async (agent) => {
      const grant = policy.data.grants.find((candidate) => candidate.agent === agent)
      if (!grant) {
        throw new Error(`The coordinator gave this workspace no ${agent} review grant.`)
      }
      return workerAccountGrantLaunchEnv(userDataPath, grant, peer)
    }
  }
}

/** Turns on automatic review for a worktree with these reviewers (AI review's per-workspace
 *  setting, the one opt-in source its trigger reads). Installed by AI review. */
type AutoReviewSetter = (worktreeId: string, reviewers: readonly string[]) => Promise<void>

let setAutoReview: AutoReviewSetter | null = null

export function installWorkerAutoReview(setter: AutoReviewSetter | null): void {
  setAutoReview = setter
}

/** Once a coordinator's worker has its worktree here, its review policy switches its reviews on. */
export function applyWorkerAutoReview(
  worktreeId: string,
  review: WorkerReviewPolicyValue | undefined
): void {
  if (!review || !setAutoReview) {
    return
  }
  void setAutoReview(worktreeId, review.reviewers).catch(() => {
    console.warn('[orchestration] automatic review could not be turned on for a worker')
  })
}
