import type { OrchestrationDb } from '../../db/orchestration-db'
import type { OrcaRuntimeService } from '../../../orca-runtime'
import { activeHostWork, linkedCheckout, type HostWork } from '../../db/hosts/host-repo-store'
import {
  answeredWorktreeBranch,
  answeredWorktreeId
} from '../../federation/remote-owned/remote-owned-answers'

/**
 * The coordinator's own checkout the owner linked a host's repository to; null leaves that work
 * without git (fail closed). The relay takes git scope only from this checkout, never from the host.
 */
export function relayGitCheckoutFor(
  db: OrchestrationDb,
  environmentId: string,
  hostRepo: string
): string | null {
  return linkedCheckout(db, environmentId, hostRepo)
}

/** The work placed on a host now (starting or running), with the repo each Task works in: what the
 *  relay may let the host's own Orca fetch for (worktree creation, restore). */
export function hostGitWork(db: OrchestrationDb, environmentId: string): HostWork[] {
  return activeHostWork(db, environmentId)
}

// Never a worker's own branch, whatever the host reports.
const PROTECTED = new Set(['main', 'master', 'trunk', 'develop', 'development', 'release', 'head'])
const BRANCH = /^[A-Za-z0-9._/-]{1,200}$/

/**
 * A reported branch the coordinator accepts as a worker's own: a plain branch name, not a
 * protected or base branch. Null refuses the binding.
 */
export function acceptableWorkerBranch(
  reported: string | null,
  baseBranch: string | null
): string | null {
  const branch = reported?.replace(/^refs\/heads\//, '').trim() ?? ''
  const base = baseBranch?.replace(/^(refs\/heads\/|refs\/remotes\/[^/]+\/|origin\/)/, '') ?? null
  if (
    !BRANCH.test(branch) ||
    branch.startsWith('-') ||
    branch.startsWith('/') ||
    branch.endsWith('/') ||
    branch.includes('..') ||
    branch.endsWith('.lock') ||
    PROTECTED.has(branch.toLowerCase()) ||
    (base !== null && branch.toLowerCase() === base.toLowerCase())
  ) {
    return null
  }
  return branch
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/**
 * The branch a remote start's worker works on, checked here: the branch a created worktree reports
 * in the start answer, or for a reused worktree its current branch read from the host. Null when
 * it is missing or not acceptable (protected, base, malformed), so pushes stay refused.
 */
export async function workerBranchForAnswer(
  runtime: Pick<OrcaRuntimeService, 'callOrchestrationWorkerServer'>,
  environmentId: string,
  answer: unknown,
  baseBranch: string | null
): Promise<string | null> {
  let reported = answeredWorktreeBranch(answer)
  const worktreeId = answeredWorktreeId(answer)
  if (reported === null && worktreeId !== null) {
    const shown = await runtime
      .callOrchestrationWorkerServer(
        environmentId,
        'worktree.show',
        { worktree: `id:${worktreeId}` },
        5_000
      )
      .catch(() => null)
    const worktree = isRecord(shown) ? shown.worktree : null
    reported = isRecord(worktree) && typeof worktree.branch === 'string' ? worktree.branch : null
  }
  return acceptableWorkerBranch(reported, baseBranch)
}
