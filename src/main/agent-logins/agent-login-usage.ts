// A login's meters from Orca's usage readings, and whether they say it is used up.
import type {
  ProviderRateLimits,
  RateLimitState,
  RateLimitWindow
} from '../../shared/agent-usage/rate-limits/rate-limit-types'
import type { AgentLoginUsageWindow } from '../../shared/agent-logins/agent-login-slot-types'

export type AgentLoginReading = {
  windows: AgentLoginUsageWindow[]
  /** Undefined: has usage; a number or null (unknown reset): used up. */
  exhaustedUntil?: number | null
}

function windowsOf(limits: ProviderRateLimits): AgentLoginUsageWindow[] {
  const named: [AgentLoginUsageWindow['kind'], RateLimitWindow | null | undefined][] = [
    ['session', limits.session],
    ['weekly', limits.weekly],
    ['weekly', limits.fableWeekly],
    ['monthly', limits.monthly]
  ]
  return [
    ...named.flatMap(([kind, window]) =>
      window ? [{ kind, usedPercent: window.usedPercent, resetsAt: window.resetsAt }] : []
    ),
    ...(limits.buckets ?? []).map((bucket) => ({
      kind: 'other' as const,
      usedPercent: bucket.usedPercent,
      resetsAt: bucket.resetsAt
    }))
  ]
}

export function agentLoginReading(
  limits: ProviderRateLimits | null | undefined,
  now = Date.now()
): AgentLoginReading | null {
  if (!limits || limits.status === 'unavailable' || limits.status === 'idle') {
    return null
  }
  const windows = windowsOf(limits)
  if (windows.length === 0) {
    return null
  }
  // A spent window whose reset already passed says nothing about now.
  const spent = windows.filter(
    (window) => window.usedPercent >= 100 && (window.resetsAt === null || window.resetsAt > now)
  )
  if (spent.length === 0) {
    return { windows }
  }
  const resets = spent.map((window) => window.resetsAt)
  return {
    windows,
    exhaustedUntil: resets.includes(null) ? null : Math.max(...resets.map(Number))
  }
}

/** The current reading can outlive a switch, so only its recorded account owns it. */
export function agentLoginReadings(
  state: RateLimitState,
  provider: 'claude' | 'codex'
): Map<string, AgentLoginReading> {
  const readings = new Map<string, AgentLoginReading>()
  const updatedAt = new Map<string, number>()
  const record = (id: string, limits: ProviderRateLimits): void => {
    const owner = limits.usageMetadata?.readingAccount
    if (
      (owner && (owner.runtime !== 'host' || owner.accountId !== id)) ||
      (updatedAt.get(id) ?? -Infinity) > limits.updatedAt
    ) {
      return
    }
    const reading = agentLoginReading(limits)
    if (reading) {
      updatedAt.set(id, limits.updatedAt)
      readings.set(id, reading)
    }
  }
  const inactive =
    provider === 'claude' ? state.inactiveClaudeAccounts : state.inactiveCodexAccounts
  for (const entry of inactive) {
    if (entry.rateLimits) {
      record(entry.accountId, entry.rateLimits)
    }
  }
  const current = state[provider]
  const owner = current?.usageMetadata?.readingAccount
  // A null id reads System default's own login: no saved account to attribute it to.
  if (current && owner?.runtime === 'host' && owner.accountId !== null) {
    record(owner.accountId, current)
  }
  return readings
}

export function isAgentLoginExhausted(
  exhaustedUntil: number | null | undefined,
  now: number
): boolean {
  return exhaustedUntil === null || (exhaustedUntil !== undefined && exhaustedUntil > now)
}
