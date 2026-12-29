import { useMemo } from 'react'
import { useAppStore } from '@/store'
import { useBotHiddenWorktreeIdentities } from '@/components/bots/workspaces/use-bot-listed-worktree-identities'
import { useRelayedWslCopies } from '@/runtime/hosts/relayed-wsl-hosts/relayed-wsl-copies-in-use'
import type { AppState } from '@/store/types'
import { composeWorktreeHostIdentity } from '../../../../../../shared/worktree/host-qualified-identity'
import { getActiveSidebarWorkspaceId } from '../../../../../../shared/workspace/identity/workspace-scope'

export type ForcedVisibleSidebarRows = {
  forcedVisibleWorktreeIds?: readonly string[]
  forcedVisibleWorktreeIdentities?: readonly string[]
}

function selectActiveWorktreeIdentity(state: AppState): string | null {
  const id = getActiveSidebarWorkspaceId(state.activeWorkspaceKey, state.activeWorktreeId)
  const worktree = id
    ? state.getKnownWorktreeById(id, state.activeWorkspaceExecutionHostId ?? undefined)
    : undefined
  return worktree ? composeWorktreeHostIdentity(worktree.hostId, worktree.id) : null
}

/** Rows listed despite the filters: the agent send target, and the active workspace while it stays active. */
export function useForcedVisibleSidebarRows(
  agentSendTargetWorktreeId: string | null
): ForcedVisibleSidebarRows {
  const activeIdentity = useAppStore(selectActiveWorktreeIdentity)
  return useMemo(
    () => ({
      forcedVisibleWorktreeIds: agentSendTargetWorktreeId ? [agentSendTargetWorktreeId] : undefined,
      forcedVisibleWorktreeIdentities: activeIdentity ? [activeIdentity] : undefined
    }),
    [agentSendTargetWorktreeId, activeIdentity]
  )
}

/** The planner's row overrides: rows listed despite the filters, rows bots list in their own place, and relayed WSL copies. */
export function useSidebarFeedRowOverrides(agentSendTargetWorktreeId: string | null) {
  const forcedVisible = useForcedVisibleSidebarRows(agentSendTargetWorktreeId)
  // The window-model list leaves these out too (compute-visible-worktrees.ts).
  const botListedWorktreeIdentities = useBotHiddenWorktreeIdentities()
  const relayedWslCopies = useRelayedWslCopies()
  return useMemo(
    () => ({ ...forcedVisible, botListedWorktreeIdentities, relayedWslCopies }),
    [forcedVisible, botListedWorktreeIdentities, relayedWslCopies]
  )
}
