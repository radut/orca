import { useMemo } from 'react'
import { chatPaneKey } from '../../../../../shared/agent-session/view/chat-pane-address'
import {
  isTerminalLeafId,
  makePaneKey
} from '../../../../../shared/workspace-layout/stable-pane-id'
import { usePaneRuntimeTarget, type ChatHeartbeatChat } from './chat-heartbeat-registry'
import { useAppStoreKey } from '@/store/use-app-store-keys'

/** The agent a tab shows, as its heartbeat names it: a chat, or the focused pane's terminal agent. */
export function useTabChatHeartbeatTarget(
  tab: { id: string; worktreeId: string },
  chatSessionId: string | undefined
): ChatHeartbeatChat | null {
  const paneKey = useAppStoreKey('terminalLayoutsByTabId', (terminalLayoutsByTabId) => {
    if (chatSessionId) {
      return chatPaneKey(chatSessionId)
    }
    const leafId = terminalLayoutsByTabId[tab.id]?.activeLeafId
    return leafId && isTerminalLeafId(leafId) ? makePaneKey(tab.id, leafId) : null
  })
  const target = usePaneRuntimeTarget(paneKey, tab.worktreeId)
  const orcaSessionId = useAppStoreKey('agentStatusByPaneKey', (agentStatusByPaneKey) => {
    const fromStatus = paneKey ? agentStatusByPaneKey.get(paneKey)?.orcaSessionId : undefined
    return fromStatus ?? chatSessionId ?? null
  })
  return useMemo(
    () => (target && orcaSessionId ? { target, orcaSessionId } : null),
    [target, orcaSessionId]
  )
}
