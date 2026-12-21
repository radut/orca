import { translate } from '@/i18n/i18n'
import type { AgentSessionQueuedMessageScheduleResult } from '../../../../../shared/agent-session/requests/agent-session-queued-message-wire'
import type {
  AdmitStructuredAgentSessionAction,
  StructuredAgentSessionAction
} from '../session/structured/writes/use-structured-agent-session-mutate'

/** Sets a card's new time; answers with what to show in the dialog, or null when it took. */
export async function rescheduleQueuedMessageCard(
  action: StructuredAgentSessionAction | null,
  messageId: string,
  sendAt: number
): Promise<string | null> {
  const unavailable = translate(
    'components.native-chat.sendLater.unavailable',
    "Can't change the time right now. Try again."
  )
  if (!action) {
    return unavailable
  }
  const outcome = await action.write<AgentSessionQueuedMessageScheduleResult>(
    'agentSession.queuedMessageSchedule',
    'agentSession.queuedMessageSchedule',
    { messageId, sendAt }
  )
  if (outcome.kind === 'not-done') {
    return outcome.notice
  }
  if (outcome.kind === 'dropped') {
    return unavailable
  }
  return outcome.value.status === 'scheduled'
    ? null
    : translate(
        'components.native-chat.sendLater.gone',
        'This message was already sent or removed.'
      )
}

/** Change time for a queue's cards, admitted at the moment it is used. */
export function queuedMessageRescheduler(admit: AdmitStructuredAgentSessionAction) {
  return (messageId: string, sendAt: number): Promise<string | null> =>
    rescheduleQueuedMessageCard(admit(), messageId, sendAt)
}
