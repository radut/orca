import { OrchestrationError } from '../../orchestration-error'
import { BOT_ITEM_MAIL_SENDER } from '../../../../../shared/bots/bot-item-mail-sender'
import { REVIEW_FINDINGS_REPORT_KIND } from '../../../../../shared/review-bot/review-bot-report'

/** `review-report`: a host's review report, or one a paired host filed and this Orca imports. */
export type OrcaAuthoredMail = 'item-mail' | 'bot-request' | 'review-report'

/** The sender and payload of mail some caller wrote: it may not pose as Orca's own item mail or
 *  carry a bot request's field, which make a receiver admit the payload's image paths. */
export function callerMailProvenance(msg: {
  from: string
  payload?: string
  orcaAuthored?: OrcaAuthoredMail
}): string | undefined {
  const { from, payload, orcaAuthored } = msg
  if (orcaAuthored === 'item-mail') {
    return payload
  }
  if (from === BOT_ITEM_MAIL_SENDER) {
    throw new OrchestrationError(
      'invalid_argument',
      `${BOT_ITEM_MAIL_SENDER} is Orca's own sender.`
    )
  }
  if (orcaAuthored === 'bot-request' || !payload) {
    return payload
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(payload)
  } catch {
    return payload
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return payload
  }
  // Only Orca files review reports; an agent's look-alike loses the mark the review bot reads.
  const posesAsReport =
    orcaAuthored !== 'review-report' &&
    'kind' in parsed &&
    parsed.kind === REVIEW_FINDINGS_REPORT_KIND
  if (!('botRequest' in parsed) && !posesAsReport) {
    return payload
  }
  return JSON.stringify(
    Object.fromEntries(
      Object.entries(parsed).filter(
        ([key]) => key !== 'botRequest' && !(posesAsReport && key === 'kind')
      )
    )
  )
}
