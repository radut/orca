import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { OrcaRuntimeService } from '../../../orca-runtime'
import type { OrchestrationDb } from '../../db/orchestration-db'
import { OrchestrationError } from '../../orchestration-error'
import { WORKER_DISPATCH_WORKTREE_EXPR } from '../../db/worker-dispatch/worker-created-worktrees'
import {
  recordWorkerAttachment,
  type RecordedAttachment
} from '../../db/worker-dispatch/worker-attachment-store'
import type { AgentLaunchModeReceipt } from '../../../../../shared/agent-launch/contracts/agent-launch-intent'
import { gitExecFileAsync } from '../../../../git/command-runner/git-exec-file'
import { captureWorktree } from '../session-archive/session-archive-git'
import {
  DEFAULT_WORKER_ATTACH_ROLE,
  WORKER_ATTACH_ROLES,
  type WorkerAttachRole
} from '../../../../../shared/orchestration/workers/worker-attach-contract'
import { attachedLaunchEnv } from './attached-git-guard'

/** The start's params with the worktree (or snapshot) and the role's env it runs with, and what to
 *  record once its Dispatch exists; no attachment when the start names no --with. */
export type AttachedStart<P> = {
  params: P
  attachment: Omit<RecordedAttachment, 'dispatchId'> | null
  /** The launch mode it runs in (a tester or reviewer only in a terminal). */
  modeFor: (mode: AgentLaunchModeReceipt) => AgentLaunchModeReceipt
  /** Records the link once the start answered with its Dispatch. */
  record: (receipt: unknown) => void
}

function refused(message: string): OrchestrationError {
  return new OrchestrationError('invalid_argument', `${message} No effects were applied.`, {
    effectsApplied: false
  })
}

/** The worktree the parent worker runs in on this host. */
export function parentWorktreeId(db: OrchestrationDb, parentId: string): string {
  const row = db.db
    .prepare(
      `SELECT ${WORKER_DISPATCH_WORKTREE_EXPR} AS worktree_id FROM worker_dispatches WHERE dispatch_id = ?`
    )
    .get(parentId)
  if (!row) {
    throw new OrchestrationError(
      'dispatch_not_found',
      `No worker ${parentId} runs on this host to attach to. No effects were applied.`,
      { effectsApplied: false }
    )
  }
  if (typeof row.worktree_id !== 'string') {
    throw refused(`${parentId} has no worktree yet; attach once it started.`)
  }
  return row.worktree_id
}

/**
 * A reviewer's own tree: the parent's work as it is now (committed, staged, unstaged and untracked,
 * less secrets and very large files), committed in a private index without touching the parent's
 * HEAD, index or files, and checked out detached next to the parent's worktree.
 */
async function reviewerSnapshot(
  parentPath: string,
  scratch: string
): Promise<{ commit: string; path: string }> {
  const staging = join(scratch, 'snapshot-staging')
  await mkdir(staging, { recursive: true })
  const captured = await captureWorktree(parentPath, staging, null)
  const commit = captured.snapshot ?? captured.head
  const path = `${parentPath}.orca-review-${randomUUID().slice(0, 8)}`
  await gitExecFileAsync(['worktree', 'add', '--detach', '--', path, commit], { cwd: parentPath })
  return { commit, path }
}

/**
 * `worker-start --with <dispatch>` on the host that runs that worker (arch §10): a peer or tester
 * works in the parent's own worktree, a reviewer in a snapshot of it; testers and reviewers get the
 * read-only git guard and their own temp, cache and output directories in their launch env.
 */
export async function prepareAttachedStart<
  P extends { with?: string; role?: string; keep?: boolean; worktree?: string; terminal?: string }
>(runtime: OrcaRuntimeService, db: OrchestrationDb, params: P): Promise<AttachedStart<P>> {
  const parentId = params.with
  if (!parentId) {
    return { params, attachment: null, modeFor: (mode) => mode, record: () => undefined }
  }
  if (params.terminal) {
    throw refused(
      "--with starts a new agent on the worker's worktree; it does not take --terminal."
    )
  }
  const role: WorkerAttachRole =
    WORKER_ATTACH_ROLES.find((r) => r === params.role) ?? DEFAULT_WORKER_ATTACH_ROLE
  const worktreeId = parentWorktreeId(db, parentId)
  if (params.worktree && params.worktree !== 'current' && params.worktree !== `id:${worktreeId}`) {
    throw refused("--with picks the worktree (its worker's); leave --worktree out.")
  }
  const guard = await attachedLaunchEnv(role)
  let worktree = `id:${worktreeId}`
  let snapshot: { commit: string; path: string } | null = null
  if (role === 'reviewer' && guard) {
    const parent = await runtime.showManagedTerminalWorkspace(worktree)
    snapshot = await reviewerSnapshot(parent.path, guard.dirs.root)
    worktree = `path:${snapshot.path}`
  }
  const attachment = {
    parentDispatchId: parentId,
    role,
    keep: params.keep === true,
    environmentId: 'local',
    snapshotCommit: snapshot?.commit ?? null,
    snapshotPath: snapshot?.path ?? null
  }
  return {
    params: { ...params, worktree, ...(guard ? { attachEnv: guard.env } : {}) },
    attachment,
    modeFor: (mode) => workerModeForAttachment(mode, role),
    record: (receipt) => recordStartedAttachment(db, attachment, receipt)
  }
}

/** A tester's or reviewer's limits ride on its launch env, which only a terminal agent takes yet. */
export function workerModeForAttachment(
  mode: AgentLaunchModeReceipt,
  role: WorkerAttachRole
): AgentLaunchModeReceipt {
  if (role === 'peer' || mode.mode !== 'structured') {
    return mode
  }
  return {
    mode: 'terminal',
    preferred: mode.preferred,
    reason: 'attached_role_limits',
    detail: `This ${role} runs with read-only git, which only a terminal agent takes yet; started a terminal worker.`
  }
}

/** Records what the started Dispatch is attached to (once the start answered with it). */
export function recordStartedAttachment(
  db: OrchestrationDb,
  attachment: AttachedStart<unknown>['attachment'],
  receipt: unknown
): void {
  const dispatchId =
    typeof receipt === 'object' &&
    receipt !== null &&
    'dispatchId' in receipt &&
    typeof receipt.dispatchId === 'string'
      ? receipt.dispatchId
      : null
  if (attachment && dispatchId) {
    recordWorkerAttachment(db, { ...attachment, dispatchId })
  }
}
