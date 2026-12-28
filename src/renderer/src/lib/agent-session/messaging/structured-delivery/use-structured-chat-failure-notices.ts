import { dispatchWasWithdrawn } from '../../../../../../shared/agent-session/requests/structured-agent-session-dispatch-rejection'
import { useStructuredAgentSessionStartFailureFacts } from '../../../../components/native-chat/messages/notices/use-structured-agent-session-start-failure-facts'
import { useStructuredAgentSessionDeliveryNotices } from '../../../../components/native-chat/session/structured/delivery/use-structured-agent-session-delivery-notices'

type FailureNoticeSession = Omit<
  Parameters<typeof useStructuredAgentSessionDeliveryNotices>[0],
  'agentName' | 'startFailures'
>

/** A structured chat's start failure facts and the delivery notices that name them. */
export function useStructuredChatFailureNotices(
  session: FailureNoticeSession,
  queuedReturned: boolean,
  agent: string,
  agentName: string
) {
  const needsFailureFacts =
    queuedReturned ||
    session.submissions.some(
      (submission) => submission.dispatchState === 'rejected' && !dispatchWasWithdrawn(submission)
    )
  const startFailures = useStructuredAgentSessionStartFailureFacts(
    session.journalItems,
    needsFailureFacts || agent === 'claude' || agent === 'antigravity',
    session.submissions
  )
  const deliveryNotices = useStructuredAgentSessionDeliveryNotices({
    ...session,
    startFailures,
    agentName
  })
  return { startFailures, deliveryNotices }
}
