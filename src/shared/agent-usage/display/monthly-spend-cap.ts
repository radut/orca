import type { ProviderApiSpend, ProviderRateLimits } from '../rate-limits/rate-limit-types'

/** Providers whose API-key readings carry a monthly cost estimate. */
export const MONTHLY_SPEND_CAP_PROVIDERS = ['claude', 'codex', 'opencode-go'] as const
export type MonthlySpendCapProvider = (typeof MONTHLY_SPEND_CAP_PROVIDERS)[number]
export type MonthlySpendCaps = Partial<Record<MonthlySpendCapProvider, number>>

export type MonthlySpendCapSettings = {
  /** Optional monthly cap (USD) on an API-key login's estimated spend; Orca only warns. */
  monthlySpendCapsUsd?: MonthlySpendCaps
  /** Last cap warning shown per provider (see monthlySpendCapWarningKey), so each fires once. */
  monthlySpendCapWarnings?: Partial<Record<MonthlySpendCapProvider, string>>
}

/** Percent of the cap at which Orca warns, once each per month. */
export const MONTHLY_SPEND_CAP_THRESHOLDS = [70, 85] as const
export type MonthlySpendCapThreshold = (typeof MONTHLY_SPEND_CAP_THRESHOLDS)[number]

export function isMonthlySpendCapProvider(
  provider: ProviderRateLimits['provider']
): provider is MonthlySpendCapProvider {
  return MONTHLY_SPEND_CAP_PROVIDERS.some((capProvider) => capProvider === provider)
}

export function monthlySpendCapFor(
  caps: MonthlySpendCaps | undefined,
  provider: ProviderRateLimits['provider']
): number | null {
  const cap = isMonthlySpendCapProvider(provider) ? caps?.[provider] : undefined
  return typeof cap === 'number' && Number.isFinite(cap) && cap > 0 ? cap : null
}

/** The highest threshold this month's estimate has reached, or null below the first. */
export function monthlySpendCapThreshold(
  spend: ProviderApiSpend | null | undefined,
  cap: number | null
): MonthlySpendCapThreshold | null {
  const cost = spend?.monthCostUsd
  if (!cap || !spend?.month || typeof cost !== 'number') {
    return null
  }
  const percent = (cost / cap) * 100
  return MONTHLY_SPEND_CAP_THRESHOLDS.findLast((threshold) => percent >= threshold) ?? null
}

/** Identity of one warning; a new month or a changed cap warns again. */
export function monthlySpendCapWarningKey(
  month: string,
  cap: number,
  threshold: MonthlySpendCapThreshold
): string {
  return `${month}:${cap}:${threshold}`
}

/** False when this month's warning for the same cap already reached this threshold or higher. */
export function shouldWarnMonthlySpendCap(lastWarning: string | undefined, key: string): boolean {
  const split = (value: string): [string, number] => {
    const at = value.lastIndexOf(':')
    return [value.slice(0, at), Number(value.slice(at + 1))]
  }
  if (!lastWarning) {
    return true
  }
  const [lastScope, lastThreshold] = split(lastWarning)
  const [scope, threshold] = split(key)
  return lastScope !== scope || !(lastThreshold >= threshold)
}
