import { randomUUID } from 'node:crypto'
import { agentSessionHostStatusBody } from '#shared/agent-session/view/agent-session-host-status-rows'
import { REPEATED_TOOL_CALL_ALERT_AT } from '#shared/agent-session/requests/repeated-tool-calls'
import type { structuredAgentStartJournal } from '../acquisition/structured-agent-start-journal'
import type { StructuredAgentSessionTurnCompletionFeed } from '../observations/structured-agent-session-turn-completion-feed'
import type { StructuredAgentSessionLogger } from './structured-agent-session-logger'

/** Tell a person once per streak, in the chat and as attention; the turn keeps running. */
export async function noteStructuredAgentSessionRepeatedCalls(
  deps: {
    startJournal: ReturnType<typeof structuredAgentStartJournal>
    feed: Pick<StructuredAgentSessionTurnCompletionFeed, 'repeatedCall'>
    logger: StructuredAgentSessionLogger
    now: () => number
  },
  sessionId: string
): Promise<void> {
  const alertId = randomUUID()
  deps.feed.repeatedCall({
    sessionId,
    alertId,
    count: REPEATED_TOOL_CALL_ALERT_AT,
    raisedAt: deps.now()
  })
  try {
    const destination = await deps.startJournal.captureAgentStartDestination(sessionId)
    if (destination) {
      const body = { ...agentSessionHostStatusBody('repeated-tool-call'), tone: 'warning' as const }
      await deps.startJournal.appendAgentStart(
        destination,
        { body, messageId: `repeated-tool-call:${alertId}` },
        deps.now()
      )
    }
  } catch (error) {
    deps.logger.warn('writing the repeated tool call notice failed', {
      scope: 'repeated-tool-call',
      sessionId,
      error
    })
  }
}
