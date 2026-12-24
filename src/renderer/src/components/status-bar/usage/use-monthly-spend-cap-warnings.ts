import { useEffect, useRef } from 'react'
import { toast } from 'sonner'
import type { ProviderRateLimits } from '../../../../../shared/agent-usage/rate-limits/rate-limit-types'
import {
  isMonthlySpendCapProvider,
  monthlySpendCapFor,
  monthlySpendCapThreshold,
  monthlySpendCapWarningKey,
  shouldWarnMonthlySpendCap
} from '../../../../../shared/agent-usage/display/monthly-spend-cap'
import { formatApiSpendUsd } from '../../../../../shared/agent-usage/display/api-spend-format'
import { getIntlLocale, translate } from '@/i18n/i18n'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { getUsageRowProviderName } from './usage-chip-title'

/** Warns once per month at 70% and 85% of a provider's monthly spend cap; never blocks. */
export function useMonthlySpendCapWarnings(providers: readonly ProviderRateLimits[]): void {
  const caps = useAppStoreKey('settings', (settings) => settings?.monthlySpendCapsUsd)
  const warned = useAppStoreKey('settings', (settings) => settings?.monthlySpendCapWarnings)
  // Why: the settings write round-trips through main, so a fast second reading must not warn twice.
  const shownRef = useRef(new Set<string>())

  useEffect(() => {
    if (!caps) {
      return
    }
    let next = warned
    for (const p of providers) {
      const spend = p.apiSpend
      const cap = monthlySpendCapFor(caps, p.provider)
      const threshold = monthlySpendCapThreshold(spend, cap)
      if (!isMonthlySpendCapProvider(p.provider) || !threshold || !cap || !spend?.month) {
        continue
      }
      const key = monthlySpendCapWarningKey(spend.month, cap, threshold)
      const shownKey = `${p.provider}:${key}`
      if (shownRef.current.has(shownKey) || !shouldWarnMonthlySpendCap(next?.[p.provider], key)) {
        continue
      }
      shownRef.current.add(shownKey)
      next = { ...next, [p.provider]: key }
      const locale = getIntlLocale()
      toast.warning(
        translate(
          'auto.components.status.bar.monthlySpendCap.title',
          '{{provider}} spend passed {{threshold}}% of your monthly cap',
          { provider: getUsageRowProviderName(p), threshold }
        ),
        {
          description: translate(
            'auto.components.status.bar.monthlySpendCap.body',
            'About {{amount}} of {{cap}} this month, estimated from local logs. Orca does not stop agents.',
            {
              amount: formatApiSpendUsd(spend.monthCostUsd ?? 0, locale),
              cap: formatApiSpendUsd(cap, locale)
            }
          )
        }
      )
    }
    if (next !== warned) {
      void appStoreActions.updateSettings({ monthlySpendCapWarnings: next })
    }
  }, [providers, caps, warned])
}
