// Which other saved account resets first while every other one is spent, for an automatic switch.
import { switchDestinationBlock } from '../../../../shared/agent-accounts/switch-destination'
import { subscriptionSpentUntil } from '../../../../shared/agent-accounts/next-account-in-order'
import { getObservedAccountUsage } from '../../../../shared/agent-usage/rate-limits/account-usage-observations'
import { readPausedAccountIds } from '../../../../shared/settings/paused-accounts'
import type { AccountSwitchSettings } from '../../../providers/accounts/automatic-account-switch'
import { hostSelectionId } from '../../../providers/accounts/host-account-mutation-queue'
import type { RateLimitService } from '../../../rate-limits/service/rate-limit-service'
import { STALE_THRESHOLD_MS } from '../../../rate-limits/service/service-types'
import { agyCooldownKey, agyQuotaGroup } from '../../../antigravity/agy-quota-group'

/** When automatic switching is on and every other switchable account for `provider` is cooling down,
 *  returns the earliest cooldown end (> now); otherwise undefined. */
export function earliestOtherCoolingDownAccountResetAt(
  ...args: Parameters<typeof earliestOtherCoolingDownAccount>
): number | undefined {
  return earliestOtherCoolingDownAccount(...args)?.at
}

/** The other account that resets first, and when, while every other one is cooling down. */
export function earliestOtherCoolingDownAccount(
  provider: string,
  settings: Partial<AccountSwitchSettings>,
  now: number,
  rateLimits?: Pick<RateLimitService, 'cachedAccountUsage' | 'cachedAntigravityAccounts'> | null,
  model?: string,
  freshness?: { staleAt: number }
): { at: number; accountId: string } | undefined {
  if (settings.automaticAccountSwitching !== true) {
    return undefined
  }
  const minUntil = <T extends { accountId: string } | { id: string }>(
    items: readonly T[],
    resetFor: (item: T) => number | undefined
  ) => {
    let earliest: { at: number; accountId: string } | undefined
    for (const item of items) {
      const until = resetFor(item)
      if (until === undefined) {
        return undefined
      }
      if (!earliest || until < earliest.at) {
        earliest = { at: until, accountId: 'accountId' in item ? item.accountId : item.id }
      }
    }
    return earliest && earliest.at > 0 && Number.isFinite(earliest.at) ? earliest : undefined
  }
  if (provider === 'claude' || provider === 'codex') {
    const activeId = hostSelectionId(provider, settings)
    const paused = readPausedAccountIds(settings, provider)
    const others = (
      (provider === 'claude' ? settings.claudeManagedAccounts : settings.codexManagedAccounts) ?? []
    ).filter((a) => a.id !== activeId && !switchDestinationBlock(a, paused))
    const cooldowns = settings.accountCooldowns?.[provider]
    const observations = rateLimits?.cachedAccountUsage(provider)
    return minUntil(others, (account) => {
      const cd = cooldowns?.[account.id]
      let until = cd !== undefined && Number.isFinite(cd) && cd > now ? cd : undefined
      const reading =
        observations &&
        getObservedAccountUsage(observations, {
          accountId: account.id,
          runtime: 'host',
          wslDistro: null
        })
      const fresh = reading && now - reading.updatedAt <= STALE_THRESHOLD_MS
      // Like the picker: an older reading still counts until its spent window's known reset.
      if (reading && (fresh || reading.updatedAt >= account.lastAuthenticatedAt)) {
        if (fresh && freshness) {
          freshness.staleAt = Math.min(freshness.staleAt, reading.updatedAt + STALE_THRESHOLD_MS)
        }
        const spent = subscriptionSpentUntil(reading, undefined, now)
        if (typeof spent === 'number' && Number.isFinite(spent) && spent > now) {
          until = until === undefined ? spent : Math.max(until, spent)
        }
      }
      return until
    })
  }
  if (provider === 'antigravity') {
    const accounts = rateLimits?.cachedAntigravityAccounts()
    if (!accounts || accounts.length < 2) {
      return undefined
    }
    const paused = readPausedAccountIds(settings, 'antigravity')
    const others = accounts.filter(
      (a) => !(a.selected ?? a.active) && !switchDestinationBlock({ id: a.accountId }, paused)
    )
    const group = agyQuotaGroup(model)
    const cooldowns = settings.accountCooldowns?.antigravity
    return minUntil(others, (account) => {
      const groups =
        group === 'all' ? (['all', 'gemini', '3p'] as const) : (['all', group] as const)
      const until = groups.reduce((max, g) => {
        const v = cooldowns?.[agyCooldownKey(account.accountId, g)]
        return v !== undefined && Number.isFinite(v) && v > now ? Math.max(max, v) : max
      }, 0)
      return until > 0 ? until : undefined
    })
  }
  return undefined
}
