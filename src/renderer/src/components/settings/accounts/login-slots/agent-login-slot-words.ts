// The words a login switching row shows, in the person's language.
import type { Translate } from '@/i18n/use-translate'
import { formatUsageLimitResetClock } from '../../../../../../shared/agent-session/failures/agent-session-usage-limit'
import type {
  AgentLoginSlotView,
  AgentLoginUsageWindow,
  AgentLoginView
} from '../../../../../../shared/agent-logins/agent-login-slot-types'

export function agentLoginLabel(login: AgentLoginView, t: Translate): string {
  return login.source === 'original'
    ? t('agentLogins.originalLogin', 'Login from before converting')
    : login.label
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
      ? t('agentLogins.exhaustedUntil', 'Used up until {{time}}', {
          time: formatUsageLimitResetClock(login.exhaustedUntil)
        })
      : t('agentLogins.exhausted', 'Used up')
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
        'Its login is in the system keychain, which a file link can’t switch; sign in again to change it.'
      )
    case 'own-accounts':
      return t('agentLogins.reason.ownAccounts', 'Switch it with its saved accounts in this page.')
    case 'database':
      return t(
        'agentLogins.reason.database',
        'Its login is in a database with its other data; sign in again to change it.'
      )
    case 'mixed-config':
      return t(
        'agentLogins.reason.mixedConfig',
        'Its keys are inside its settings file; change them there or sign in again.'
      )
    case 'follows-claude':
      return t(
        'agentLogins.reason.followsClaude',
        'Uses the Claude Code login, so it switches with Claude.'
      )
    case 'unknown-location':
      return t(
        'agentLogins.reason.unknownLocation',
        'No single login file is known for it; if you know it, add it below by its path.'
      )
  }
}

export function agentLoginReachText(slot: AgentLoginSlotView, t: Translate): string {
  return slot.reach === 'live'
    ? t(
        'agentLogins.reach.live',
        'Running {{agent}} sessions pick up a switch on their next request, without a restart.',
        { agent: slot.name }
      )
    : t(
        'agentLogins.reach.nextSession',
        'Running {{agent}} sessions keep their login; idle chats and new sessions use the switched one.',
        { agent: slot.name }
      )
}
