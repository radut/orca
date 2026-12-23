import { createContext } from 'react'
import type { RuntimeClientTarget } from '../../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { getRuntimeTargetForWorktreeOwner } from '@/lib/files/access/file-owner-runtime-target'
import { getConnectionIdFromState } from '@/lib/workspace/ownership/connection-owner-resolution'
import { useAppStore } from '@/store/index'
import { chatWorkspaceByTabId as findTerminalTabWorktreeId } from '../../../../lib/agent-session/tab-identity/structured-chat-tab-index'
import type {
  AgentConversationRow,
  AgentListResult
} from '../../../../../../shared/agent-conversations/agent-conversation-contracts'
import type {
  RuntimeTerminalListResult,
  RuntimeTerminalSummary
} from '../../../../../../shared/terminal/runtime/runtime-terminal-contracts'

/** Where a composer's chat lives: its terminal tab, or its structured chat's workspace. */
export type HostSessionScope = { terminalTabId: string; structuredWorktreeId?: string }

/** The composer's scope, for its chat and terminal chips to look up what they name. */
export const NativeChatHostSessionScopeContext = createContext<HostSessionScope | null>(null)

const LIST_TIMEOUT_MS = 5_000
// As `agent.list` reads every workspace, no terminal page may hide one.
const TERMINAL_LIST_LIMIT = 10_000
// Chips opened together share one read; `@` always reads anew.
const REUSE_MS = 15_000

/** Null where a list could not be read (an older or unreachable host). */
export type HostSessionListRead = {
  agents: readonly AgentConversationRow[] | null
  terminals: readonly RuntimeTerminalSummary[] | null
}

/** The host a composer's chat runs on, or null where its agent could not read a picked chat or
 *  terminal: over SSH its CLI reaches mail only, and an unresolved owner is never guessed. */
export function hostSessionTarget(
  scope: HostSessionScope
): { target: RuntimeClientTarget; worktreeId: string | undefined } | null {
  const state = useAppStore.getState()
  const worktreeId =
    scope.structuredWorktreeId ??
    findTerminalTabWorktreeId(state.tabsByWorktree, scope.terminalTabId)
  if (!worktreeId) {
    return null
  }
  const target = getRuntimeTargetForWorktreeOwner(state, worktreeId)
  if (!target || getConnectionIdFromState(state, worktreeId) !== null) {
    return null
  }
  return { target, worktreeId }
}

export function hostSessionTargetKey(target: RuntimeClientTarget): string {
  return target.kind === 'local' ? 'local' : target.environmentId
}

const reads = new Map<string, { at: number; read: Promise<HostSessionListRead> }>()

/** The host's chats (with terminal agents) and terminals, through the caller's own access. */
export function readHostSessionLists(
  target: RuntimeClientTarget,
  fresh = false
): Promise<HostSessionListRead> {
  const key = hostSessionTargetKey(target)
  const kept = reads.get(key)
  if (!fresh && kept && Date.now() - kept.at < REUSE_MS) {
    return kept.read
  }
  const read = Promise.allSettled([
    callRuntimeRpc<AgentListResult>(target, 'agent.list', {}, { timeoutMs: LIST_TIMEOUT_MS }),
    callRuntimeRpc<RuntimeTerminalListResult>(
      target,
      'terminal.list',
      { limit: TERMINAL_LIST_LIMIT, includeVisualLayouts: false, includePreview: false },
      { timeoutMs: LIST_TIMEOUT_MS }
    )
  ]).then(([agents, terminals]) => ({
    agents: agents.status === 'fulfilled' ? agents.value.agents : null,
    terminals: terminals.status === 'fulfilled' ? terminals.value.terminals : null
  }))
  reads.set(key, { at: Date.now(), read })
  return read
}
