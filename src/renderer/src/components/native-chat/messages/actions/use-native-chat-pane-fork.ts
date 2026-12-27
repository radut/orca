import { useMemo } from 'react'
import type { AgentJournalCursor } from '../../../../../../shared/agent-session/journal/agent-session-journal-identity'
import type { AgentSessionLatestTurn } from '../../../../../../shared/agent-session/agent-session-wire'
import type {
  AgentJournalSubmission,
  AgentJournalRenderItem
} from '../../../../../../shared/agent-session/journal/agent-session-journal-types'
import type { AgentSessionOptionsResult } from '../../../../../../shared/agent-session/options/protocol/agent-session-options-result'
import type { NativeChatMessage } from '../../../../../../shared/native-chat/native-chat-types'
import type { NativeChatStructuredViewProps } from '@/components/native-chat/native-chat-view-types'
import { useNativeChatFork, type NativeChatPaneForks } from './use-native-chat-fork'
import { useNativeChatSideChat } from './use-native-chat-side-chat'

/** A structured pane's fork, shared by its response rows, `/fork` and `/btw`. */
export function useNativeChatPaneFork(
  pane: Pick<NativeChatStructuredViewProps, 'sessionId' | 'tabId' | 'agent' | 'target'>,
  chat: {
    journalItems: readonly AgentJournalRenderItem[]
    submissions?: readonly AgentJournalSubmission[]
    latestTurn?: AgentSessionLatestTurn | null
    epoch: string | null
    contextFloor: AgentJournalCursor | undefined
    forkSupport: AgentSessionOptionsResult['forkSupport']
    messages?: readonly NativeChatMessage[]
  },
  worktreeId: string | null
): NativeChatPaneForks {
  const fork = useNativeChatFork({
    sessionId: pane.sessionId,
    tabId: pane.tabId,
    agent: pane.agent,
    target: pane.target,
    worktreeId,
    items: chat.journalItems,
    submissions: chat.submissions,
    latestTurn: chat.latestTurn,
    epoch: chat.epoch,
    contextFloor: chat.contextFloor,
    sessionForkSupport: chat.forkSupport,
    messages: chat.messages
  })
  const sideChat = useNativeChatSideChat(fork)
  return useMemo(() => ({ fork, sideChat }), [fork, sideChat])
}
