import type { MobileSessionTabSummary } from './mobile-session-tab-rows'
import { isMobileTerminalTabRunningAgent } from './mobile-terminal-tab-agent'

// Still the agent's tab, not a shell it returned to (which keeps the agent's finished status).
const isAgentTab = (tab: MobileSessionTabSummary['tab']) =>
  tab.type === 'agent-session' || (tab.type === 'terminal' && isMobileTerminalTabRunningAgent(tab))

/**
 * Agent tabs that finished and were read: done (an idle state can be a working one gone quiet),
 * still the agent's tab rather than a shell it returned to, not pinned, not a bot's Home
 * (botAvatar), and not the open tab.
 */
export function finishedMobileSessionTabs<T extends MobileSessionTabSummary>(
  rows: readonly T[],
  activeTabId: string | null
): T[] {
  return rows.filter(
    ({ tab, dotState, unread, botAvatar }) =>
      dotState === 'done' &&
      !unread &&
      !botAvatar &&
      tab.id !== activeTabId &&
      tab.type !== 'markdown' &&
      tab.type !== 'file' &&
      tab.type !== 'browser' &&
      tab.isPinned !== true &&
      isAgentTab(tab)
  )
}
