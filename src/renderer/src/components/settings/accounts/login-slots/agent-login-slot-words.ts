// The words a login switching row shows, in the person's language.
import type { Translate } from '@/i18n/use-translate'
import { formatUsageLimitResetClock } from '../../../../../../shared/agent-session/failures/agent-session-usage-limit'
import type {
  AgentLoginSlotView,
  AgentLoginUsageWindow,
  AgentLoginView
} from '../../../../../../shared/agent-logins/agent-login-slot-types'

/** The account's sign-in name; "Account N" only when the agent's login names no one. */
export function agentLoginLabel(login: AgentLoginView, t: Translate): string {
  return login.label || t('agentLogins.accountNumber', 'Account {{n}}', { n: login.ordinal ?? 1 })
}

function windowName(kind: AgentLoginUsageWindow['kind'], t: Translate): string {
  switch (kind) {
    case 'session':
      return t('agentLogins.window.session', 'Session')
    case 'weekly':
      return t('agentLogins.window.weekly', 'Week')
    case 'monthly':
      return t('agentLogins.window.monthly', 'Month')
    case 'other':
      return t('agentLogins.window.other', 'Limit')
  }
}

/** "Session 40% · Week 85%", or that it is used up and when it has usage again. */
export function agentLoginUsageSummary(login: AgentLoginView, t: Translate): string {
  if (!login.signedIn) {
    return t('agentLogins.notSignedIn', 'Not signed in yet')
  }
  if ('exhaustedUntil' in login) {
    return typeof login.exhaustedUntil === 'number'
      ? t('agentLogins.exhaustedUntil', 'Usage used up until {{time}}', {
          time: formatUsageLimitResetClock(login.exhaustedUntil)
        })
      : t('agentLogins.exhausted', 'Usage used up')
  }
  if (login.usage.length === 0) {
    return ''
  }
  return login.usage
    .map((window) => `${windowName(window.kind, t)} ${Math.round(window.usedPercent)}%`)
    .join(' · ')
}

/** Why an agent is switched by signing in again instead of by Convert; null when it converts. */
export function agentLoginUnsupportedText(slot: AgentLoginSlotView, t: Translate): string | null {
  switch (slot.unsupported) {
    case undefined:
      return null
    case 'keychain':
      return t(
        'agentLogins.reason.keychain',
        'Its sign-in is in the system keychain, which Orca can’t copy; sign in again to change the account.'
      )
    case 'own-accounts':
      return t('agentLogins.reason.ownAccounts', 'Change it with its saved accounts on this page.')
    case 'database':
      return t(
        'agentLogins.reason.database',
        'Its sign-in is in a database with its other data; sign in again to change the account.'
      )
    case 'mixed-config':
      return t(
        'agentLogins.reason.mixedConfig',
        'Its keys are inside its settings file; change them there or sign in again.'
      )
    case 'follows-claude':
      return t(
        'agentLogins.reason.followsClaude',
        'Uses the Claude Code account, so it changes with Claude.'
      )
    case 'unknown-location':
      return t(
        'agentLogins.reason.unknownLocation',
        'No single sign-in file is known for it; if you know it, add it below by its path.'
      )
  }
}

export function agentLoginReachText(slot: AgentLoginSlotView, t: Translate): string {
  // Why: Claude Code reloads its login file when its mtime changes, before each request.
  if (slot.agent === 'claude' && (slot.reach === 'chat-restart' || slot.reach === 'live')) {
    return t(
      'agentLogins.reach.liveClaude',
      "Chats move to the new account, and running terminals use it from their next request. Orca also names it in Claude's config; the account Claude Code shows refreshes when it restarts."
    )
  }
  return slot.reach === 'chat-restart' || slot.reach === 'live'
    ? t(
        'agentLogins.reach.live',
        'Chats move to the new account; terminals pick it up when {{agent}} restarts.',
        { agent: slot.name }
      )
    : t(
        'agentLogins.reach.nextSession',
        'Running {{agent}} sessions keep their account; idle chats and new sessions use the new one.',
        { agent: slot.name }
      )
}
