import type React from 'react'
import type {
  ProviderApiSpend,
  ProviderRateLimits
} from '../../../../../shared/agent-usage/rate-limits/rate-limit-types'
import { formatApiSpend } from '../../../../../shared/agent-usage/display/api-spend-format'
import {
  monthlySpendCapFor,
  monthlySpendCapThreshold
} from '../../../../../shared/agent-usage/display/monthly-spend-cap'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { ProviderIcon } from './provider-usage-labels'
import {
  formatApiSpendChipTitle,
  formatApiSpendUnit,
  formatMonthlySpendCapLine
} from './usage-chip-title'

/** "~$4.20 today" for an API-key login; muted when idle, tinted past 70%/85% of a monthly cap. */
export function ApiSpendChip({
  p,
  spend,
  className,
  compact,
  compactBar,
  hostLabel,
  measuring
}: {
  p: ProviderRateLimits
  spend: ProviderApiSpend
  className: string
  /** Narrow bar: the amount, plus "tok" when it counts tokens. */
  compact: boolean
  compactBar: boolean
  hostLabel?: string
  measuring: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const locale = useIntlLocale()
  const cap = useAppStoreKey('settings', (settings) =>
    monthlySpendCapFor(settings?.monthlySpendCapsUsd, p.provider)
  )
  const capThreshold = monthlySpendCapThreshold(spend, cap)
  const display = formatApiSpend(spend, locale)
  const title = measuring
    ? undefined
    : [
        formatApiSpendChipTitle(p, spend, t, locale),
        cap ? formatMonthlySpendCapLine(spend, cap, t, locale) : null,
        hostLabel
      ]
        .filter(Boolean)
        .join('\n')
  const unit = formatApiSpendUnit(display, t, compact)
  const amountClass =
    capThreshold === 85
      ? 'text-destructive'
      : capThreshold === 70
        ? 'text-status-warning-text'
        : display.idle
          ? 'text-muted-foreground'
          : compactBar
            ? 'text-foreground'
            : undefined
  return (
    <span className={className} title={title}>
      <ProviderIcon provider={p.provider} size={12} />
      <span className="tabular-nums">
        <span className={amountClass}>{display.amount}</span>
        {unit ? <span className="text-muted-foreground">{` ${unit}`}</span> : null}
      </span>
    </span>
  )
}
