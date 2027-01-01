import { getIntlLocale, translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'
import { uiDateTimeFormat } from '@/i18n/ui-intl-formatters'
import { SHORT_MONTH_DAY } from '../../../../shared/i18n/regional-date-time-format'

const SHARE_END_DAY: Intl.DateTimeFormatOptions = {
  month: 'short',
  day: 'numeric',
  year: 'numeric'
}

export function formatDateRange(
  range: string,
  intlLocale: string = getIntlLocale(),
  t: Translate = translate
): string {
  const now = new Date()
  const end = uiDateTimeFormat(SHARE_END_DAY, intlLocale).format(now)
  if (range === 'all') {
    return t('auto.components.stats.share.card.utils.throughDate', 'Through {{date}}', {
      date: end
    })
  }
  const days = Number.parseInt(range)
  if (Number.isNaN(days)) {
    return end
  }
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1))
  const startStr = uiDateTimeFormat(SHORT_MONTH_DAY, intlLocale).format(start)
  return `${startStr} – ${end}`
}

// Same labels as the usage panes' range picker, so the card reads like the pane it came from.
export const RANGE_LABELS: Record<string, string> = {
  get '7d'() {
    return translate('auto.components.stats.ClaudeUsagePane.rangeLast7Days', 'Last 7 days')
  },
  get '30d'() {
    return translate('auto.components.stats.ClaudeUsagePane.rangeLast30Days', 'Last 30 days')
  },
  get '90d'() {
    return translate('auto.components.stats.ClaudeUsagePane.rangeLast90Days', 'Last 90 days')
  },
  get all() {
    return translate('auto.components.stats.ClaudeUsagePane.rangeAllTime', 'All time')
  }
}
