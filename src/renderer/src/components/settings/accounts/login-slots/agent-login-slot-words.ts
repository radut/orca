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
    default:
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

export function agentLoginUnsupportedText(slot: AgentLoginSlotView, t: Translate): string | null {
  switch (slot.unsupported) {
    case 'keychain':
      return t(
        'agentLogins.unsupported.keychain',
        '{{agent}} keeps its login in the system keychain here, not in a file, so it switches with new sessions only.',
        { agent: slot.name }
      )
    case undefined:
      return null
    default:
      return t(
        'agentLogins.unsupported.other',
        "Login switching isn't available for {{agent}} here.",
        {
          agent: slot.name
        }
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
