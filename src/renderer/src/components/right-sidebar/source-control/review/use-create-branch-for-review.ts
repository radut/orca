import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { hostRpcErrorText } from '@/lib/host-copy/host-copy-text'
import { switchRuntimeGitBranch } from '@/runtime/source-control/git/runtime-git-branch-client'
import type { RuntimeClientTarget } from '#shared/remote-runtime/host-catalog/runtime-client-target'
import { sanitizeBranchSlug } from '#shared/source-control/ai/naming/branch-name-from-work'
import { requireGitOwnerTarget } from '../sync/worktree-git-owner-target'
import type { SourceControlWorktreeOperationState } from '../panel/use-worktree-operation-state'
import type { CreatePrIntentRunOptions } from './use-create-pr-intent-run'

export type CreateBranchForReviewDialogState = {
  fromBranch: string
  suggestedName: string
  error: string | null
  pending: boolean
}

type OwnedDialog = CreateBranchForReviewDialogState & {
  ownerKey: string
  worktreeId: string
  worktreePath: string
  target: RuntimeClientTarget | null
}

type Continuation = { ownerKey: string; branch: string; fromBranch: string; deadline: number }

const CONTINUE_WITHIN_MS = 60_000

// The host is part of the key: a same-path copy on another host shares the worktree id.
function workspaceKey(
  worktreeId: string | null,
  worktreePath: string | null,
  target: RuntimeClientTarget | null
): string {
  return JSON.stringify([worktreeId, worktreePath, target])
}

function suggestReviewBranchName(draft: string): string {
  const fromDraft = sanitizeBranchSlug(draft.split('\n')[0] ?? '')
  return fromDraft || `changes-${new Date().toISOString().slice(0, 10)}`
}

/** Create PR from the default branch: switch to a new branch at HEAD, then run the usual intent. */
export function useCreateBranchForReview({
  activeRepoTarget,
  activeWorktreeId,
  branchName,
  operationStore,
  recordBranchSwitchOutcome,
  refreshActiveGitStatusAfterMutation,
  runCreatePrIntent,
  worktreePath
}: {
  activeRepoTarget: RuntimeClientTarget | null
  activeWorktreeId: string | null
  branchName: string
  operationStore: SourceControlWorktreeOperationState['operationStore']
  recordBranchSwitchOutcome: SourceControlWorktreeOperationState['recordBranchSwitchOutcome']
  refreshActiveGitStatusAfterMutation: () => Promise<void>
  runCreatePrIntent: (options?: CreatePrIntentRunOptions) => Promise<void>
  worktreePath: string | null
}) {
  const [dialog, setDialog] = useState<OwnedDialog | null>(null)
  const ownerKey = workspaceKey(activeWorktreeId, worktreePath, activeRepoTarget)
  // The dialog names one workspace's branch; another workspace must not inherit it.
  if (dialog && dialog.ownerKey !== ownerKey) {
    setDialog(null)
  }
  const continueOn = useRef<Continuation | null>(null)
  const latest = useRef({ ownerKey, branchName, runCreatePrIntent })
  // Continue once the panel reads the new branch, so the intent run pins the branch it now owns.
  const continueWhenSwitched = useCallback(() => {
    const pending = continueOn.current
    const now = latest.current
    if (!pending) {
      return
    }
    // A late or detoured read must not commit, publish and open a review without a click.
    if (
      pending.ownerKey !== now.ownerKey ||
      Date.now() > pending.deadline ||
      (now.branchName && now.branchName !== pending.branch && now.branchName !== pending.fromBranch)
    ) {
      continueOn.current = null
    } else if (pending.branch === now.branchName) {
      continueOn.current = null
      void now.runCreatePrIntent()
    }
  }, [])
  useEffect(() => {
    latest.current = { ownerKey, branchName, runCreatePrIntent }
    continueWhenSwitched()
  }, [branchName, continueWhenSwitched, ownerKey, runCreatePrIntent])

  const openCreateBranchForReview = useCallback(() => {
    continueOn.current = null
    if (!activeWorktreeId || !worktreePath) {
      return
    }
    setDialog({
      ownerKey: workspaceKey(activeWorktreeId, worktreePath, activeRepoTarget),
      worktreeId: activeWorktreeId,
      worktreePath,
      target: activeRepoTarget,
      fromBranch: branchName,
      suggestedName: suggestReviewBranchName(operationStore.getState().draft),
      error: null,
      pending: false
    })
  }, [activeRepoTarget, activeWorktreeId, branchName, operationStore, worktreePath])

  const closeCreateBranchForReview = useCallback(() => {
    setDialog((current) => (current?.pending ? current : null))
  }, [])

  const confirmCreateBranchForReview = useCallback(
    async (name: string) => {
      if (!dialog || dialog.pending) {
        return
      }
      if (dialog.ownerKey !== latest.current.ownerKey) {
        setDialog(null)
        return
      }
      const pendingDialog = { ...dialog, error: null, pending: true }
      setDialog(pendingDialog)
      // Only the dialog this call opened may change; a workspace switch already closed it.
      const settle = (next: OwnedDialog | null): void =>
        setDialog((current) => (current === pendingDialog ? next : current))
      try {
        // A new branch at HEAD carries commits and uncommitted changes; the host refuses mid-operation.
        const result = await switchRuntimeGitBranch(
          {
            target: requireGitOwnerTarget(dialog.target),
            worktreeId: dialog.worktreeId,
            worktreePath: dialog.worktreePath
          },
          { kind: 'new', name: name.trim() }
        )
        if (result.warning) {
          toast.warning(result.warning, { duration: 15000 })
        }
        settle(null)
        continueOn.current = {
          ownerKey: dialog.ownerKey,
          branch: result.branch,
          fromBranch: dialog.fromBranch,
          deadline: Date.now() + CONTINUE_WITHIN_MS
        }
        continueWhenSwitched()
        recordBranchSwitchOutcome(refreshActiveGitStatusAfterMutation)
      } catch (failure) {
        settle({
          ...dialog,
          suggestedName: name,
          pending: false,
          error:
            failure instanceof Error
              ? hostRpcErrorText(failure)
              : translate(
                  'sourceControl.createBranchForReview.failed',
                  "Orca couldn't create the branch. Try again."
                )
        })
      }
    },
    [continueWhenSwitched, dialog, recordBranchSwitchOutcome, refreshActiveGitStatusAfterMutation]
  )

  return {
    createBranchForReviewDialog: dialog,
    openCreateBranchForReview,
    closeCreateBranchForReview,
    confirmCreateBranchForReview
  }
}
