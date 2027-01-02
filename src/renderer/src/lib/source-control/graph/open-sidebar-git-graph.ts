import { toast } from 'sonner'
import { useAppStore } from '@/store/index'
import { selectRightSidebarOwnerWorktreeId } from '@/lib/workspace/creation/worktree-creation-surface'
import { gitGraphUpdateMessage, openGitGraph, probeGitGraphSupport } from './git-graph-tab'

/** The activity bar's Git Graph item: opens the full Git Graph tab for the sidebar's workspace. */
export async function openSidebarWorkspaceGitGraph(): Promise<void> {
  const worktreeId = selectRightSidebarOwnerWorktreeId(useAppStore.getState())
  if (!worktreeId) {
    return
  }
  // Why: openGitGraph ignores an old remote host silently; the item must say why nothing opened.
  if ((await probeGitGraphSupport(worktreeId)) === false) {
    toast.error(gitGraphUpdateMessage(worktreeId))
    return
  }
  await openGitGraph(worktreeId)
}
