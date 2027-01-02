import type { AppState } from '@/store/types'
import type { AgentProviderSessionMetadata } from '../../../../../shared/agent-session/lifecycle/agent-session-resume'
import { agentProviderSessionsEqual } from '../../../../../shared/agent-session/lifecycle/resume/agent-provider-session-equality'
import { conversationAgentOf } from '#shared/agent-session/lifecycle/resume/custom-agent-resume'
import { parsePaneKey } from '../../../../../shared/workspace-layout/stable-pane-id'
import { stablePaneHasLivePty } from './sleeping-agent-pane-ownership'

type LivePaneState = Pick<
  AppState,
  'agentStatusByPaneKey' | 'ptyIdsByTabId' | 'terminalLayoutsByTabId'
>

/** The pane whose live agent reports this conversation, on any host this window mirrors. */
export function findLiveProviderSessionPaneKey(
  state: LivePaneState,
  agent: string,
  providerSession: AgentProviderSessionMetadata,
  exceptPaneKey?: string
): string | null {
  for (const entry of state.agentStatusByPaneKey.values()) {
    const pane = entry.paneKey === exceptPaneKey ? null : parsePaneKey(entry.paneKey)
    if (
      pane !== null &&
      conversationAgentOf(entry.agentType, entry.harness) === agent &&
      agentProviderSessionsEqual(agent, entry.providerSession, providerSession) &&
      stablePaneHasLivePty(
        pane.tabId,
        pane.leafId,
        state.ptyIdsByTabId,
        state.terminalLayoutsByTabId[pane.tabId]
      )
    ) {
      return entry.paneKey
    }
  }
  return null
}
