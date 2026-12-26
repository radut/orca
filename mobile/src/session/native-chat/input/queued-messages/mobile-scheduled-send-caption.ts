import { readScheduledSendHold } from '../../../../../../src/shared/agent-session/requests/agent-session-scheduled-send'
import { SHORT_MONTH_DAY_TIME } from '../../../../../../src/shared/i18n/regional-date-time-format'
import type { Translate } from '../../../../i18n/mobile-i18n'
import { getUiIntlLocale, uiDateTimeFormat } from '../../../../i18n/ui-intl-locale'

/** A message set for later on the desktop: when it sends, or that its time passed unsent. */
export function mobileScheduledSendCaption(
  pausedReason: string | undefined,
  t: Translate
): string | null {
  const hold = readScheduledSendHold(pausedReason)
  if (!hold) {
    return null
  }
  const time = uiDateTimeFormat(SHORT_MONTH_DAY_TIME, getUiIntlLocale()).format(new Date(hold.at))
  return hold.missed
    ? t('chat.queuedMessages.scheduledMissed', 'Not sent — its time passed at {{time}}', { time })
    : t('chat.queuedMessages.scheduledSends', 'Sends {{time}}', { time })
}
