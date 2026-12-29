import { readMemoryHold } from '../../../../../../src/shared/agent-session/requests/agent-session-memory-hold'
import { readScheduledSendHold } from '../../../../../../src/shared/agent-session/requests/agent-session-scheduled-send'
import { SHORT_MONTH_DAY_TIME } from '../../../../../../src/shared/i18n/regional-date-time-format'
import type { Translate } from '../../../../i18n/mobile-i18n'
import { intlLocaleFor, uiDateTimeFormat } from '../../../../i18n/ui-intl-locale'
import type { SupportedUiLocale } from '../../../../../../src/shared/i18n/ui-locale'

/** A message held on the desktop: when it sends, that its time passed unsent, or that it waits for memory. */
export function mobileScheduledSendCaption(
  pausedReason: string | undefined,
  t: Translate,
  uiLocale: SupportedUiLocale
): string | null {
  if (readMemoryHold(pausedReason)) {
    return t(
      'chat.queuedMessages.memoryHeld',
      'Waiting for memory — sends once the computer has memory to spare'
    )
  }
  const hold = readScheduledSendHold(pausedReason)
  if (!hold) {
    return null
  }
  const time = uiDateTimeFormat(SHORT_MONTH_DAY_TIME, intlLocaleFor(uiLocale)).format(
    new Date(hold.at)
  )
  return hold.missed
    ? t('chat.queuedMessages.scheduledMissed', 'Not sent — its time passed at {{time}}', { time })
    : t('chat.queuedMessages.scheduledSends', 'Sends {{time}}', { time })
}
