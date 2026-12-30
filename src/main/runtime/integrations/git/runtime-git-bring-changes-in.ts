import { isWslUncPath } from '../../../../shared/file-access/wsl-paths'
import type {
  BringChangesInPreview,
  BringChangesInRequest,
  BringChangesInResult,
  BringChangesInUndoResult
} from '../../../../shared/git/worktrees/bring-changes-in'
import { isFolderRepo } from '../../../../shared/repository/repo-kind'
import {
  localGitOptionsForTarget,
  requireLocalRuntimeGitRoute,
  type RuntimeGitCommandHost,
  type RuntimeGitTarget
} from './runtime-git-command-target'

export type RuntimeBringChangesInCall =
  | { action: 'preview'; worktree: string }
  | ({ action: 'apply'; worktree: string; callerId: string } & BringChangesInRequest)
  | { action: 'undo'; worktree: string; callerId: string; undoId: string }

export type RuntimeBringChangesInReply =
  | BringChangesInPreview
  | BringChangesInResult
  | BringChangesInUndoResult

/** Runs only where the repository lives: a local checkout of this host, never a relayed SSH one. */
async function resolveTarget(
  host: RuntimeGitCommandHost,
  selector: string
): Promise<RuntimeGitTarget> {
  const target = await host.resolveRuntimeGitTarget(selector)
  requireLocalRuntimeGitRoute(target)
  if (target.repo && isFolderRepo(target.repo)) {
    throw new Error('This workspace is not a Git checkout.')
  }
  if (target.worktree.git.isMainWorktree) {
    throw new Error('This workspace is already the main checkout.')
  }
  // Why: the task snapshot uses a temporary index on this host's disk, which Git inside WSL cannot address.
  if (localGitOptionsForTarget(target).wslDistro || isWslUncPath(target.worktree.path)) {
    throw new Error('Bringing changes in is not available for WSL projects yet.')
  }
  return target
}

export async function runRuntimeBringChangesIn(
  host: RuntimeGitCommandHost,
  call: RuntimeBringChangesInCall
): Promise<RuntimeBringChangesInReply> {
  const target = await resolveTarget(host, call.worktree)
  const options = localGitOptionsForTarget(target)
  const { applyBringChangesIn, previewBringChangesIn, undoBringChangesIn } =
    await import('../../../git/worktrees/bring-changes-in/bring-changes-in-apply')
  switch (call.action) {
    case 'preview':
      return previewBringChangesIn(target.worktree.path, options)
    case 'apply':
      return applyBringChangesIn(
        target.worktree.path,
        {
          mode: call.mode,
          expectedMainHead: call.expectedMainHead,
          expectedResultTree: call.expectedResultTree
        },
        call.callerId,
        options
      )
    case 'undo':
      return undoBringChangesIn(call.undoId, call.callerId, options)
  }
}
