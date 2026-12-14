import { useMemo } from 'react'
import type { AgentJournalSubmission } from '../../../../../../src/shared/agent-session/journal/agent-session-journal-types'
import type { AgentSessionQueuedMessage } from '../../../../../../src/shared/agent-session/requests/agent-session-queued-message-wire'
import type { StructuredAgentSessionOptimisticMessage } from '../../../../../../src/shared/agent-session/view/structured-agent-session-message-projection'
import { steeringQueuedMessageEchoes } from '../../../../../../src/shared/agent-session/view/structured-agent-session-steering-echoes'

/** This phone's sends in flight, plus steers the host holds for the running turn: drawn as sent
 *  messages, never as queue cards, as on desktop. */
export function useMobileStructuredTranscriptSends(
  chat: {
    queuedMessages?: readonly AgentSessionQueuedMessage[] | null
    queuePause?: unknown
    submissions: readonly AgentJournalSubmission[]
  },
  optimistic: readonly StructuredAgentSessionOptimisticMessage[],
  isWorking: boolean
): readonly StructuredAgentSessionOptimisticMessage[] {
  const { queuedMessages, submissions } = chat
  const queuePaused = chat.queuePause != null
  return useMemo(() => {
    const steering = steeringQueuedMessageEchoes(queuedMessages, submissions, optimistic, {
      agentWorking: isWorking,
      queuePaused
    })
    if (steering.length === 0) {
      return optimistic
    }
    const shown = new Set(optimistic.map((send) => send.clientMessageId))
    const added = steering.filter((echo) => !shown.has(echo.clientMessageId))
    return added.length === 0 ? optimistic : [...optimistic, ...added]
  }, [isWorking, optimistic, queuePaused, queuedMessages, submissions])
}
