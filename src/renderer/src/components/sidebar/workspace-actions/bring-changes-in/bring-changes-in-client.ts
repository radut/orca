import { HOSTS_BEFORE, isMethodMissing } from '#shared/older-versions/hosts-before'
import { translate } from '@/i18n/i18n'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { toRuntimeWorktreeSelector } from '@/runtime/rpc/targets/runtime-worktree-selector'
import { useAppStore } from '@/store'
import { runtimeTargetForWorktreeOwner } from '@/store/slices/worktrees/listing/worktree-owner-target'
import type {
  BringChangesInPreview,
  BringChangesInRequest,
  BringChangesInResult,
  BringChangesInUndoResult
} from '#shared/git/worktrees/bring-changes-in'
import type { RpcMethodName } from '#shared/rpc-contract/rpc-params-catalog.generated'

// Why long: the snapshot hashes the task's changed files, which can take a while in large checkouts.
const TIMEOUT_MS = 120_000

// Why: Apply snapshots, merges and writes in one call; the host finishes it even when the client stops waiting.
const APPLY_TIMEOUT_MS = 600_000

async function call<T>(
  worktreeId: string,
  method: RpcMethodName,
  params: object,
  timeoutMs = TIMEOUT_MS
): Promise<T> {
  const target = runtimeTargetForWorktreeOwner(useAppStore.getState(), worktreeId)
  try {
    return await callRuntimeRpc<T>(
      target,
      method,
      { worktree: toRuntimeWorktreeSelector(worktreeId), ...params },
      { timeoutMs, wake: true }
    )
  } catch (error) {
    if (isMethodMissing(error, HOSTS_BEFORE.v1_4_327)) {
      throw new Error(
        translate(
          'components.sidebar.bringChangesIn.needsNewerHost',
          'Bringing changes in needs a newer Orca on the host that owns this repository.'
        )
      )
    }
    throw error
  }
}

export function previewBringChangesIn(worktreeId: string): Promise<BringChangesInPreview> {
  return call(worktreeId, 'git.bringChangesInPreview', {})
}

export function applyBringChangesIn(
  worktreeId: string,
  request: BringChangesInRequest
): Promise<BringChangesInResult> {
  return call(worktreeId, 'git.bringChangesInApply', request, APPLY_TIMEOUT_MS)
}

export function undoBringChangesIn(
  worktreeId: string,
  undoId: string
): Promise<BringChangesInUndoResult> {
  return call(worktreeId, 'git.bringChangesInUndo', { undoId })
}
