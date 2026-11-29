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

/** Readings per login: the selected login reads as the provider's current account; saved
 *  accounts read by id. */
export function agentLoginReadings(
  state: RateLimitState,
  provider: 'claude' | 'codex',
  activeLoginId: string | null,
  switchedAt = 0
): Map<string, AgentLoginReading> {
  const readings = new Map<string, AgentLoginReading>()
  const inactive =
    provider === 'claude' ? state.inactiveClaudeAccounts : state.inactiveCodexAccounts
  for (const entry of inactive) {
    const reading = agentLoginReading(entry.rateLimits)
    if (reading) {
      readings.set(entry.accountId, reading)
    }
  }
  const current = state[provider]
  const active = current && current.updatedAt >= switchedAt ? agentLoginReading(current) : null
  if (activeLoginId && active) {
    readings.set(activeLoginId, active)
  }
  return readings
}

export function isAgentLoginExhausted(
  exhaustedUntil: number | null | undefined,
  now: number
): boolean {
  return exhaustedUntil === null || (exhaustedUntil !== undefined && exhaustedUntil > now)
}
