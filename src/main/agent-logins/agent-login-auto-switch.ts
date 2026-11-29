// Watches converted agents' usage: records which logins are used up, moves the link to the next
// login with usage when automatic switching is on, and tells the person once every login is used up.
import { formatUsageLimitResetClock } from '../../shared/agent-session/failures/agent-session-usage-limit'
import { englishTranslate } from '../../shared/i18n/english-translate'
import {
  earliestAgentLoginReset,
  nextAgentLoginWithUsage,
  type AgentLoginEntry
} from './agent-login-catalog'
import type { AgentLoginSlotService } from './agent-login-slot-service'
import { withRecord } from './agent-login-slot-service'
import type { AgentLoginRecord } from './agent-login-state-file'

export type AgentLoginNotice = { id: string; title: string; body: string }

/** A used-up login with no reset time is retried this long after it was seen used up. */
const UNKNOWN_RESET_RETRY_MS = 30 * 60_000

export const AGENT_LOGIN_NOTICE_COPY = {
  allExhaustedTitle: 'Every {{agent}} account has used up its usage',
  allExhaustedAt: 'Next reset: {{time}}. Orca changes to that account and continues then.',
  allExhaustedUnknown: 'Orca changes to the first account with usage again and continues then.',
  accountNumber: 'Account {{n}}',
  switchedTitle: '{{agent}} now uses {{account}}',
  switchedBody: 'Usage ran out on {{from}}; stopped work continues on {{account}}.'
} as const

type Translate = (key: string, fallback: string, values?: Record<string, unknown>) => string

export class AgentLoginAutoSwitch {
  private timer: ReturnType<typeof setTimeout> | undefined
  private running: Promise<void> | null = null
  private again = false

  constructor(
    private readonly service: AgentLoginSlotService,
    private readonly deps: {
      notify: (notice: AgentLoginNotice) => void
      translate?: () => Translate | undefined
      now?: () => number
    }
  ) {}

  private now(): number {
    return this.deps.now?.() ?? Date.now()
  }

  private text(
    code: keyof typeof AGENT_LOGIN_NOTICE_COPY,
    values: Record<string, unknown>
  ): string {
    const english = AGENT_LOGIN_NOTICE_COPY[code]
    const translate = this.deps.translate?.()
    return translate
      ? translate(`agentLogins.notices.${code}`, english, values)
      : englishTranslate(code, english, values)
  }

  private label(login: AgentLoginEntry): string {
    return login.label || this.text('accountNumber', { n: login.ordinal ?? 1 })
  }

  /** Coalesced: a check asked for while one runs runs once more after it. */
  check(): Promise<void> {
    if (this.running) {
      this.again = true
      return this.running
    }
    this.running = this.run()
      .catch((error: unknown) => console.warn('[agent-logins] Usage check failed:', error))
      .finally(() => {
        this.running = null
        if (this.again) {
          this.again = false
          void this.check()
        }
      })
    return this.running
  }

  dispose(): void {
    clearTimeout(this.timer)
  }

  private async run(): Promise<void> {
    let wakeAt: number | null = null
    for (const [agent, record] of Object.entries((await this.service.read()).agents)) {
      if (!record.adopted || !this.service.adapter(agent).usage) {
        continue
      }
      const reset = await this.checkAgent(agent)
      if (reset !== null && (wakeAt === null || reset < wakeAt)) {
        wakeAt = reset
      }
    }
    clearTimeout(this.timer)
    if (wakeAt !== null) {
      // Wake a little after the reset so the reading taken then shows the new window.
      this.timer = setTimeout(() => void this.check(), Math.max(5_000, wakeAt - this.now() + 5_000))
      this.timer.unref?.()
    }
  }

  /** Returns when to look again: the earliest reset among used-up logins. */
  private async checkAgent(agent: string): Promise<number | null> {
    const now = this.now()
    const adapter = this.service.adapter(agent)
    return this.service.mutate(async (state) => {
      const record = state.agents[agent]
      if (!record?.adopted) {
        return { result: null }
      }
      const entries = await this.service.entries(agent, state)
      let next = withRecord(state, agent, remember(record, entries, now))
      const active = entries.find((login) => login.id === record.activeLoginId)
      const exhausted = active && 'exhaustedUntil' in active
      const candidate = nextAgentLoginWithUsage(entries, record.activeLoginId, now)
      if (exhausted && candidate && record.autoSwitch) {
        next = await this.service.switchNow(next, agent, candidate.id, 'auto')
        const login = this.label(candidate)
        this.deps.notify({
          id: `agent-logins:switched:${agent}:${candidate.id}:${now}`,
          title: this.text('switchedTitle', { agent: adapter.name, account: login }),
          body: this.text('switchedBody', { from: this.label(active), account: login })
        })
        return { state: next, result: earliestAgentLoginReset(entries) }
      }
      const current = next.agents[agent] ?? record
      if (
        exhausted &&
        entries.filter((login) => login.signedIn).every((login) => 'exhaustedUntil' in login)
      ) {
        const until = earliestAgentLoginReset(entries)
        if (current.allExhaustedNotifiedAt === undefined) {
          this.deps.notify({
            id: `agent-logins:exhausted:${agent}:${now}`,
            title: this.text('allExhaustedTitle', { agent: adapter.name }),
            body:
              until === null
                ? this.text('allExhaustedUnknown', {})
                : this.text('allExhaustedAt', { time: formatUsageLimitResetClock(until, now) })
          })
          next = withRecord(next, agent, { ...current, allExhaustedNotifiedAt: now })
        }
        return { state: next, result: until ?? now + UNKNOWN_RESET_RETRY_MS }
      }
      const { allExhaustedNotifiedAt: _told, ...cleared } = current
      return { state: withRecord(next, agent, cleared), result: earliestAgentLoginReset(entries) }
    })
  }
}

/** Keep what the readings said, so a login stays known used up while another is selected. */
function remember(
  record: AgentLoginRecord,
  entries: readonly AgentLoginEntry[],
  now: number
): AgentLoginRecord {
  const known = (id: string): number | null | undefined =>
    record.accountExhaustedUntil[id] ??
    record.logins.find((login) => login.id === id)?.exhaustedUntil
  // An unknown reset keeps the retry time it first got, so a repeat check changes nothing.
  const until = (login: AgentLoginEntry): number | undefined => {
    if (!('exhaustedUntil' in login)) {
      return undefined
    }
    const previous = known(login.id)
    return (
      login.exhaustedUntil ??
      (typeof previous === 'number' && previous > now ? previous : now + UNKNOWN_RESET_RETRY_MS)
    )
  }
  const accounts: Record<string, number | null> = {}
  for (const login of entries) {
    const value = login.source === 'account' ? until(login) : undefined
    if (value !== undefined) {
      accounts[login.id] = value
    }
  }
  return {
    ...record,
    accountExhaustedUntil: accounts,
    logins: record.logins.map((stored) => {
      const login = entries.find((entry) => entry.id === stored.id)
      const value = login ? until(login) : undefined
      const { exhaustedUntil: _old, ...rest } = stored
      return value === undefined ? rest : { ...rest, exhaustedUntil: value }
    })
  }
}
