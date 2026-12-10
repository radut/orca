import { englishTranslate } from '../../shared/i18n/english-translate'
import { getRuntimeDesktopSurface } from '../runtime/construction/runtime-desktop-surface'

export type AgentLoginNotice = { id: string; title: string; body: string }

let notify: ((notice: AgentLoginNotice) => void) | undefined
let hasRunningTerminal: ((agent: 'claude' | 'codex') => boolean) | undefined

export function bindAgentLoginNotices(
  send: (notice: AgentLoginNotice) => void,
  runningTerminal: (agent: 'claude' | 'codex') => boolean
): void {
  notify = send
  hasRunningTerminal = runningTerminal
}

export function agentLoginNotice(notice: AgentLoginNotice): void {
  notify?.(notice)
}

export function notifyLinkedTerminalRestart(
  agent: 'claude' | 'codex',
  name: string,
  switchedAt: number | undefined
): void {
  if (!hasRunningTerminal?.(agent)) {
    return
  }
  const surface = getRuntimeDesktopSurface()
  const translate = surface.translateNotification?.bind(surface) ?? englishTranslate
  const values = { agent: name }
  agentLoginNotice({
    id: `agent-login-terminal-${agent}-${switchedAt}`,
    title: translate('agentLogins.notices.accountChanged', '{{agent}} account changed', values),
    body: translate(
      'agentLogins.notices.restartTerminal',
      'Account changed — restart {{agent}} in the terminal to use it.',
      values
    )
  })
}
