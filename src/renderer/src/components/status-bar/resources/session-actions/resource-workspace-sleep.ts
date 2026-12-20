import type { Translate } from '@/i18n/use-translate'
import type { AppState } from '../../../../store/types'
import {
  selectFolderWorkspaces,
  selectWorktreesByRepo
} from '../../../../store/workspaces/catalog/workspace-record-fields'
import { getIndexedAllWorktrees } from '../../../../store/slices/worktrees/listing/worktree-catalog-index'
import { hasSleepableWorkspaceActivity } from '../../../sidebar/workspace-actions/context-menu/workspace-lineage-menu-actions'
import { getDeleteStateForWorktreeHost } from '../../../sidebar/workspace-actions/deletion/worktree-delete-state-host-match'
import { folderWorkspaceToWorktree } from '../../../../../../shared/folder-workspaces/folder-workspace-worktree'
import type { Worktree } from '../../../../../../shared/worktree/types'

export type ResourceWorkspaceSleep = { worktree: Worktree; reason: null } | { reason: string }

function findWorkspaceRecord(state: AppState, worktreeId: string): Worktree | null {
  const worktree = getIndexedAllWorktrees(selectWorktreesByRepo(state)).find(
    (item) => item.id === worktreeId
  )
  if (worktree) {
    return worktree
  }
  const folder = selectFolderWorkspaces(state)
    .map(folderWorkspaceToWorktree)
    .find((item) => item.id === worktreeId)
  return folder ?? null
}

/** Whether a Resources row's workspace can sleep, judged as the sidebar's Sleep item judges it. */
export function resolveResourceWorkspaceSleep(
  state: AppState,
  worktreeId: string | null,
  t: Translate
): ResourceWorkspaceSleep {
  const worktree = worktreeId ? findWorkspaceRecord(state, worktreeId) : null
  if (!worktree) {
    return {
      reason: t(
        'resourceManager.sleepNoWorkspace',
        'Not a workspace open in this window, so it cannot sleep from here.'
      )
    }
  }
  if (getDeleteStateForWorktreeHost(worktree, state.deleteStateByWorktreeId)?.isDeleting) {
    return { reason: t('resourceManager.sleepDeleting', 'This workspace is being deleted.') }
  }
  if (!hasSleepableWorkspaceActivity(worktree.id, state)) {
    return {
      reason: t(
        'resourceManager.sleepNothingOpen',
        'No open terminals, browsers or chats in this workspace to close.'
      )
    }
  }
  return { worktree, reason: null }
}
