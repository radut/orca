// A converted Claude or Codex switches on the shared automatic switch seam: a chat stopped by a usage
// limit moves the agent's login file to the next account with usage, instead of the saved selection.
import { formatUsageLimitResetClock } from '../../shared/agent-session/failures/agent-session-usage-limit'
import { englishTranslate } from '../../shared/i18n/english-translate'
import { cutCooldownResetAt } from '../../shared/settings/host-owned-settings'
import type {
  AutomaticAccountSwitchResult,
  AutomaticSwitchAdapter,
  HostAutomaticAccountSwitchRequest
} from '../providers/accounts/automatic-switch-adapter'
import {
  earliestAgentLoginReset,
  nextAgentLoginWithUsage,
  type AgentLoginEntry
} from './agent-login-catalog'
import type { AgentLoginNotice } from './agent-login-notices'
import { usesLinkedLogin } from './agent-login-selection-route'
import { withRecord, type AgentLoginSlotService } from './agent-login-slot-service'
import type { AgentLoginRecord } from './agent-login-state-file'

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

export type LinkedLoginSwitchDeps = {
  slots: () => AgentLoginSlotService | null
  revision: () => number
  notify: (notice: AgentLoginNotice) => void
  translate?: () => Translate | undefined
  now?: () => number
}

type Plan = {
  candidate: AgentLoginEntry | null
  from: AgentLoginEntry | undefined
  notice: AgentLoginNotice | null
}

/** Wraps the saved-account adapter: a converted agent switches its login file, others keep it. */
export function linkedLoginSwitchAdapter(
  managed: AutomaticSwitchAdapter,
  deps: LinkedLoginSwitchDeps
): AutomaticSwitchAdapter {
  const agent = managed.provider
  const record = (): AgentLoginRecord | undefined => {
    const current = usesLinkedLogin(agent) ? deps.slots()?.current().agents[agent] : undefined
    return current?.adopted ? current : undefined
  }
  return {
    provider: agent,
    label: managed.label,
    // Only stops after the last switch count: earlier ones ran on the previous account.
    after: () => {
      const current = record()
      if (!current) {
        return managed.after()
      }
      return current.autoSwitch ? (current.switchedAt ?? 0) : Infinity
    },
    idle: () => (record() ? true : managed.idle()),
    stateKey: (now) =>
      record() ? `${managed.stateKey(now)}|login:${deps.revision()}` : managed.stateKey(now),
    switch: (request) =>
      record() ? switchLinkedLogin(agent, managed.label, request, deps) : managed.switch(request)
  }
}

async function switchLinkedLogin(
  agent: string,
  name: string,
  { cuts, isCurrent, commitAtCut }: HostAutomaticAccountSwitchRequest,
  deps: LinkedLoginSwitchDeps
): Promise<AutomaticAccountSwitchResult | undefined> {
  const slots = deps.slots()
  const now = deps.now?.() ?? Date.now()
  const fromId = slots?.current().agents[agent]?.activeLoginId
  if (!slots || !fromId) {
    return undefined
  }
  const affected = cuts.filter(
    (candidate) =>
      (candidate.launchedAccountId === undefined || candidate.launchedAccountId === fromId) &&
      cutCooldownResetAt(candidate.cut, now) > now &&
      isCurrent(candidate)
  )
  const trigger = affected[0]
  if (!trigger) {
    return undefined
  }
  const until = Math.max(...affected.map((entry) => cutCooldownResetAt(entry.cut, now)))
  const text = (code: keyof typeof AGENT_LOGIN_NOTICE_COPY, values: Record<string, unknown>) => {
    const english = AGENT_LOGIN_NOTICE_COPY[code]
    const translate = deps.translate?.()
    return translate
      ? translate(`agentLogins.notices.${code}`, english, values)
      : englishTranslate(code, english, values)
  }
  const label = (login: AgentLoginEntry) =>
    login.label || text('accountNumber', { n: login.ordinal ?? 1 })
  const plan = await slots.mutate<Plan | null>(async (state) => {
    const current = state.agents[agent]
    if (!current?.adopted || !current.autoSwitch || current.activeLoginId !== fromId) {
      return { result: null }
    }
    const held = withRecord(state, agent, holdExhausted(current, fromId, until, now))
    const entries = await slots.entries(agent, held)
    const candidate = nextAgentLoginWithUsage(entries, fromId, now)
    let next = remember(held.agents[agent] ?? current, entries, now)
    let notice: AgentLoginNotice | null = null
    const allOut = entries
      .filter((login) => login.signedIn)
      .every((login) => 'exhaustedUntil' in login)
    if (!candidate && allOut) {
      if ((next.allExhaustedNoticeUntil ?? 0) <= now) {
        const reset = earliestAgentLoginReset(entries)
        notice = {
          id: `agent-logins:exhausted:${agent}:${now}`,
          title: text('allExhaustedTitle', { agent: name }),
          body:
            reset === null
              ? text('allExhaustedUnknown', {})
              : text('allExhaustedAt', { time: formatUsageLimitResetClock(reset, now) })
        }
        next = { ...next, allExhaustedNoticeUntil: reset ?? now + UNKNOWN_RESET_RETRY_MS }
      }
    } else {
      const { allExhaustedNoticeUntil: _told, ...cleared } = next
      next = cleared
    }
    return {
      state: withRecord(held, agent, next),
      result: { candidate, from: entries.find((login) => login.id === fromId), notice }
    }
  })
  if (plan?.notice) {
    deps.notify(plan.notice)
  }
  const candidate = plan?.candidate
  if (!candidate) {
    return undefined
  }
  return commitAtCut(trigger, async () => {
    if (!isCurrent(trigger)) {
      return undefined
    }
    const moved = await slots.mutate(async (state) => {
      const current = state.agents[agent]
      if (!current?.adopted || !current.autoSwitch || current.activeLoginId !== fromId) {
        return { result: false }
      }
      return { state: await slots.switchNow(state, agent, candidate.id, 'auto'), result: true }
    })
    if (!moved) {
      return undefined
    }
    const account = label(candidate)
    deps.notify({
      id: `agent-logins:switched:${agent}:${candidate.id}:${now}`,
      title: text('switchedTitle', { agent: name, account }),
      body: text('switchedBody', {
        from: plan.from ? label(plan.from) : name,
        account
      })
    })
    return { ...trigger, movedTo: account }
  })
}

/** The stopped chats' account stays used up until their reset, whatever the last reading said. */
function holdExhausted(
  record: AgentLoginRecord,
  loginId: string,
  until: number,
  now: number
): AgentLoginRecord {
  const held = Object.entries(record.chatExhaustedUntil ?? {}).filter(([, reset]) => reset > now)
  const previous = record.chatExhaustedUntil?.[loginId] ?? 0
  return {
    ...record,
    chatExhaustedUntil: Object.fromEntries([...held, [loginId, Math.max(previous, until)]])
  }
}

/** Keep what the readings said, so a login stays known used up while another is selected. */
export function remember(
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
