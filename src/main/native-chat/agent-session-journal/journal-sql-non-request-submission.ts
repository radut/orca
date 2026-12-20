import { agentJournalSubmissionReturnedToCard } from '../../../shared/agent-session/requests/agent-session-queued-submission'
import type { JournalSqlStatusContext } from './journal-sql-status-context'
import type { JournalStatusItem } from './journal-status-items'

/** A refused send returned to its card or a steer answered inside a turn is not a request boundary. */
export function nonRequestUserSubmission(
  state: JournalSqlStatusContext,
  item: JournalStatusItem['item']
): boolean {
  if (item.body.kind !== 'message' || item.body.role !== 'user') {
    return false
  }
  const send = state.inputForItem(item.itemId)
  return (
    send !== undefined &&
    (agentJournalSubmissionReturnedToCard(send) || send.answeredInTurn?.via === 'steer')
  )
}
