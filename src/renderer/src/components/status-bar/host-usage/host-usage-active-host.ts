import type { AppState } from '@/store/types'
import { getAgentStatusEpochNow } from '@/lib/agent-status/evidence/agent-status-epoch-clock'
import { getTabIdToWorktreeId } from '@/lib/workspace/tabs/tab-worktree-index'
import { getResolvedExecutionHostIdForWorktree } from '@/lib/workspace/ownership/resolved-worktree-execution-host'
import {
  LOCAL_EXECUTION_HOST_ID,
  parseExecutionHostId,
  type ExecutionHostId
} from '../../../../../shared/execution-host/execution-host'
import { isFreshNonDoneAgentStatus } from '../../../../../shared/agent-status/contracts/agent-status-freshness'
import { resolveAgentStatusWorktreeId } from '../../../../../shared/agent-status/identity/agent-status-worktree-attribution'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'

function hostOfWorktree(state: AppState, worktreeId: string | null): ExecutionHostId {
  return getResolvedExecutionHostIdForWorktree(state, worktreeId) ?? LOCAL_EXECUTION_HOST_ID
}

/** The host the focused workspace runs on; null for direct SSH, which has no status route. */
export function selectActiveUsageHostId(state: AppState): ExecutionHostId | null {
  const parsed = parseExecutionHostId(hostOfWorktree(state, state.activeWorktreeId))
  return !parsed || parsed.kind === 'ssh' ? null : parsed.id
}

export function usageHostTarget(hostId: ExecutionHostId | null): RuntimeClientTarget | null {
  const parsed = parseExecutionHostId(hostId)
  if (!parsed || parsed.kind === 'ssh') {
    return null
  }
  return parsed.kind === 'runtime'
    ? { kind: 'environment', environmentId: parsed.environmentId }
    : { kind: 'local' }
}

/** Agents working now in this client's workspaces on that host. */
export function countLiveAgentsOnHost(state: AppState, hostId: ExecutionHostId): number {
  const now = getAgentStatusEpochNow(state.agentStatusEpoch)
  const worktreeIdByTabId = getTabIdToWorktreeId(state.tabsByWorktree)
  let count = 0
  for (const entry of state.agentStatusByPaneKey.values()) {
    if (!isFreshNonDoneAgentStatus(entry, now)) {
      continue
    }
    const worktreeId = resolveAgentStatusWorktreeId(entry, worktreeIdByTabId)
    if (worktreeId && hostOfWorktree(state, worktreeId) === hostId) {
      count++
    }
  }
  return count
}
