import { readAgentSessionFailureFact } from '../../../shared/agent-session/failures/agent-session-failure'
import type { JournalSqlStatusContext } from './status/journal-sql-status-context'
import type { JournalStatusItem } from './status/journal-status-items'

export const TRANSIENT_RETRY_DELAY_MS = 60_000
const TRANSIENT_DETAIL = /overload|\b5\d\d\b|internal server error|bad gateway/i

/** The provider's server failed (overloaded or 5xx); not a refusal, sign-in or usage limit. */
export function turnFailedTransiently(
  state: JournalSqlStatusContext,
  turn: JournalStatusItem['item']
): boolean {
  for (const { item } of state.select({ kind: 'scoped-statuses', turnItemId: turn.itemId })) {
    const body = state.displayed(item.itemId)?.body
    const fact = body?.kind === 'status' ? readAgentSessionFailureFact(body.failure) : null
    if (
      fact?.kind === 'providerUnavailable' ||
      (fact?.kind === 'providerResponseFailed' && TRANSIENT_DETAIL.test(fact.detail?.text ?? ''))
    ) {
      return true
    }
  }
  return false
}
