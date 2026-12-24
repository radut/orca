import { uiDateTimeFormat } from '@/i18n/ui-intl-formatters'
import type { Translate } from '@/i18n/use-translate'
import { TIME_NUMERIC } from '../../../../../../shared/i18n/regional-date-time-format'

/** The pending automatic retry, in the region's clock; null once it is due. */
export function checksPanelAutoRetryText(
  t: Translate,
  autoRetryAt: number | undefined,
  now: number,
  intlLocale: string | undefined
): string | null {
  if (autoRetryAt === undefined || autoRetryAt <= now) {
    return null
  }
  return t(
    'auto.components.right.sidebar.ChecksPanel.review.auto_retry',
    'Orca will retry at {{time}}.',
    {
      time: uiDateTimeFormat(TIME_NUMERIC, intlLocale).format(new Date(autoRetryAt))
    }
  )
}
