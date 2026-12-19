import { getIntlLocale, translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'
import { uiDateTimeFormat } from '@/i18n/ui-intl-formatters'
import type { RegionalDateTimeFormat } from '../../../../../shared/i18n/regional-date-time-format'
import { startOfLocalDay } from '../../../../../shared/automations/scheduling/automation-cron-occurrence'

const HISTORY_DAY: Intl.DateTimeFormatOptions = { dateStyle: 'full' }
const HISTORY_TIME: Intl.DateTimeFormatOptions = { timeStyle: 'short' }

export function getHistoryFormats(intlLocale: string = getIntlLocale()): {
  dateFormat: RegionalDateTimeFormat
  timeFormat: RegionalDateTimeFormat
} {
  return {
    dateFormat: uiDateTimeFormat(HISTORY_DAY, intlLocale),
    timeFormat: uiDateTimeFormat(HISTORY_TIME, intlLocale)
  }
}

export function formatDayHeading(
  startsAt: number,
  now: number,
  dateFormat: RegionalDateTimeFormat,
  t: Translate = translate
): string {
  const today = startOfLocalDay(now)
  if (startsAt === today) {
    return t('browser.history.today', 'Today')
  }
  if (startsAt === startOfLocalDay(today - 1)) {
    return t('browser.history.yesterday', 'Yesterday')
  }
  return dateFormat.format(startsAt)
}
