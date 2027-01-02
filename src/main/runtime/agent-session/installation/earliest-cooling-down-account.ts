// Which other saved account resets first while every other one is spent, for an automatic switch.
import { switchDestinationBlock } from '../../../../shared/agent-accounts/switch-destination'
import * as demandEval from '../../../../shared/agent-accounts/next-account-in-order'
import * as cdCodec from '../../../../shared/agent-accounts/account-cooldown-codec'
import { getObservedAccountUsage } from '../../../../shared/agent-usage/rate-limits/account-usage-observations'
import { usageLoginRefusedAt } from '#shared/agent-usage/rate-limits/usage-sign-out'
import { isAutomaticSwitchingOn } from '#shared/settings/automatic-account-switching'
import { readPausedAccountIds } from '../../../../shared/settings/paused-accounts'
import { effectiveProviderCooldowns } from '../../../../shared/settings/account-fallback-cooldowns'
import type { AccountSwitchSettings } from '../../../providers/accounts/automatic-account-switch'
import { hostSelectionId } from '../../../providers/accounts/host-account-mutation-queue'
import type { RateLimitService } from '../../../rate-limits/service/rate-limit-service'
import { STALE_THRESHOLD_MS } from '../../../rate-limits/service/service-types'

export type SwitchRateLimits = Pick<
  RateLimitService,
  'cachedAccountUsage' | 'cachedAntigravityAccounts' | 'cachedUsageRevision'
>
export const isSwitchProvider = (p: string): p is 'claude' | 'codex' | 'antigravity' =>
  p === 'claude' || p === 'codex' || p === 'antigravity'

/** When automatic switching is on and every other switchable account for `provider` is cooling down,
 *  returns the earliest cooldown end (> now); otherwise undefined. */
export function earliestOtherCoolingDownAccountResetAt(
  ...args: Parameters<typeof earliestOtherCoolingDownAccount>
): number | undefined {
  return earliestOtherCoolingDownAccount(...args)?.at
}

/** The other account that resets first, and when, while every other one is cooling down. */
export function earliestOtherCoolingDownAccount(
  p: string,
  s: Partial<AccountSwitchSettings>,
  now: number,
  rl?:
    | (Pick<SwitchRateLimits, 'cachedAccountUsage' | 'cachedAntigravityAccounts'> &
        Partial<Pick<SwitchRateLimits, 'cachedUsageRevision'>>)
    | null,
  model?: string,
  freshness?: { staleAt: number },
  sourceId?: string | null
): { at: number; accountId: string } | undefined {
  if (!isAutomaticSwitchingOn(s, p) || !isSwitchProvider(p)) {
    return undefined
  }
  const paused = readPausedAccountIds(s, p)
  const demand = demandEval.deriveAccountQuotaDemand({ provider: p, model })
  const rev = rl?.cachedUsageRevision?.()
  const obs = p === 'antigravity' ? undefined : rl?.cachedAccountUsage(p, true)
  const eff = effectiveProviderCooldowns(
    s,
    p,
    rl,
    now,
    rl ? { service: rl, revision: rev, observations: obs } : undefined
  )
  const cd = cdCodec.indexProviderCooldowns(p, eff)
  type RLArg = Parameters<typeof demandEval.evaluatePayerDemand>[1]
  const check = (id: string, r: RLArg, auth?: { lastAuthenticatedAt: number }) => {
    const payers = [cdCodec.hostCooldownPayer(p, id)]
    const o = { payers, cd, staleMs: STALE_THRESHOLD_MS, retainStale: p !== 'antigravity', auth }
    const v = demandEval.evaluatePayerDemand(demand, r, now, o)
    if (freshness && v.freshUntil !== undefined) {
      freshness.staleAt = Math.min(freshness.staleAt, v.freshUntil - 1)
    }
    return { accountId: id, v }
  }
  let checked: { accountId: string; v: demandEval.PayerDemandVerdict }[]
  if (p === 'antigravity') {
    const agy = rl?.cachedAntigravityAccounts() ?? []
    const c = (id: string) => cdCodec.canonicalCooldownPayerId(p, id)
    const sc = typeof sourceId === 'string' ? c(sourceId) : sourceId
    const isSrc = (a: (typeof agy)[number]) =>
      sourceId !== undefined ? c(a.accountId) === sc : Boolean(a.selected ?? a.active)
    const ok = (a: (typeof agy)[number]) => !isSrc(a) && !paused.has(a.accountId)
    checked = agy.length > 1 ? agy.filter(ok).map((a) => check(a.accountId, a.rateLimits)) : []
  } else {
    const activeId = sourceId !== undefined ? sourceId : hostSelectionId(p, s)
    const roster = (p === 'claude' ? s.claudeManagedAccounts : s.codexManagedAccounts) ?? []
    checked = roster.flatMap((a) => {
      if (a.id === activeId || switchDestinationBlock(a, paused)) {
        return []
      }
      const r =
        obs && getObservedAccountUsage(obs, { accountId: a.id, runtime: 'host', wslDistro: null })
      const out = Math.max(
        a.signedOutAt ?? -Infinity,
        (r && usageLoginRefusedAt(r, now)) ?? -Infinity
      )
      return out >= a.lastAuthenticatedAt ? [] : [check(a.id, r, a)]
    })
  }
  const at = demandEval.earliestViablePayerResetAt(
    checked.map((entry) => entry.v),
    now
  )
  const first = at === undefined ? undefined : checked.find((entry) => entry.v.freesAt === at)
  return at !== undefined && first ? { at, accountId: first.accountId } : undefined
}
