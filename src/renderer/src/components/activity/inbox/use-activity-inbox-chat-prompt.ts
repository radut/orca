// The approval or question a native chat in the inbox waits on, read and answered the way its chat does.
import { useCallback, useEffect, useMemo, useRef } from 'react'
import { useAppStoreEntry } from '@/store/use-app-store-keys'
import { chatPaneKeySessionId } from '#shared/agent-session/view/chat-pane-address'
import { structuredAgentSessionTargetForHost } from '@/runtime/native-chat/session-ownership/structured-agent-session-owner'
import type { RuntimeClientTarget } from '#shared/remote-runtime/host-catalog/runtime-client-target'
import { useStructuredAgentSessionRead } from '../../native-chat/session/structured/read/use-structured-agent-session-read'
import { useStructuredAgentSessionMutate } from '../../native-chat/session/structured/writes/use-structured-agent-session-mutate'
import { useStructuredPromptResponseHold } from '../../native-chat/prompts/use-structured-prompt-response-hold'
import {
  cancelStructuredAgentSessionPrompt,
  respondToStructuredAgentSessionPrompt
} from '../../native-chat/prompts/structured-agent-session-prompt-response'
import { awaitingCurrentRequestsAuthority } from '#shared/agent-session/requests/agent-session-current-requests'
import {
  pendingStructuredSessionPrompts,
  type StructuredPromptItem
} from '#shared/agent-session/view/structured-agent-session-message-projection'
import type { AgentSessionPromptResponse } from '#shared/agent-session/requests/prompts/agent-session-question-answer'
import type { AgentPaneThread } from '../threads/activity-thread-types'

export type ActivityInboxChatPrompt = {
  /** False until the host has said which requests are open: history alone is never answered. */
  ready: boolean
  prompt: StructuredPromptItem | null
  respond: (item: StructuredPromptItem, response: AgentSessionPromptResponse) => Promise<unknown>
  holds: (item: StructuredPromptItem) => boolean
  /** Withdraws exactly this prompt; never stops the chat's turn. Null when not done. */
  cancel: (item: StructuredPromptItem) => Promise<unknown>
}

/** The chat a thread shows and the runtime that serves it, as the chat's own tab names them; null for a terminal agent. */
export function useActivityInboxChatAddress(
  thread: AgentPaneThread
): { sessionId: string; target: RuntimeClientTarget } | null {
  const sessionId = chatPaneKeySessionId(thread.paneKey)
  const stampedHost = useAppStoreEntry(
    'unifiedTabsByWorktree',
    sessionId ? thread.worktree.id : null,
    (tabs) => tabs?.find((tab) => tab.id === thread.tab.id)?.executionHostId ?? null
  )
  // Only an owner the chat or its workspace records; a guessed host could answer a different chat.
  const host = stampedHost ?? thread.worktree.hostId ?? thread.repo?.executionHostId ?? null
  const target = useMemo(() => structuredAgentSessionTargetForHost(host), [host])
  return useMemo(() => (sessionId && target ? { sessionId, target } : null), [sessionId, target])
}

/** Reads without holding the agent or marking the chat seen; mounted only for rows blocked on you. */
export function useActivityInboxChatPrompt(
  sessionId: string,
  target: RuntimeClientTarget
): ActivityInboxChatPrompt {
  const read = useStructuredAgentSessionRead({
    sessionId,
    target,
    isVisible: true,
    isViewed: false
  })
  const stateRef = useRef(read.state)
  useEffect(() => {
    stateRef.current = read.state
  }, [read.state])
  const { admit } = useStructuredAgentSessionMutate({ sessionId, target, stateRef })
  const respond = useCallback(
    (item: StructuredPromptItem, response: AgentSessionPromptResponse) =>
      respondToStructuredAgentSessionPrompt({ item, response, action: admit() }),
    [admit]
  )
  const hold = useStructuredPromptResponseHold(respond)
  const cancel = useCallback(
    (item: StructuredPromptItem) =>
      cancelStructuredAgentSessionPrompt(admit(), undefined, {
        itemId: item.itemId,
        expectedRevision: item.revision
      }),
    [admit]
  )
  const [prompt] = pendingStructuredSessionPrompts({
    journalItems: read.state.items,
    currentRequests: read.state.currentRequests,
    actionablePromptIds: read.state.actionablePromptIds
  })
  return {
    ready: !awaitingCurrentRequestsAuthority(read.state),
    prompt: prompt ?? null,
    respond: hold.respond,
    holds: hold.holds,
    cancel
  }
}
