import type { RuntimeNotifier } from '../../runtime/client/events/runtime-notifier-contract'
import type { RuntimeNotifierWindowChannel } from '#shared/backend/backend-window-relay-channels'

/** Terminal tab and pane edits main asks of a window: each goes to the window drawing the tab (R4). */
export function terminalTabWindowNotices(routing: {
  sendToTabOwner: (
    tabId: string,
    channel: RuntimeNotifierWindowChannel,
    payload?: unknown
  ) => boolean
}): Pick<
  RuntimeNotifier,
  'renameTerminal' | 'setTabViewMode' | 'setPaneTitle' | 'closeTerminal' | 'closeTerminalPane'
> {
  const { sendToTabOwner } = routing
  return {
    renameTerminal: (tabId, title, _worktreeId, options) =>
      sendToTabOwner(tabId, 'ui:renameTerminal', { tabId, title, ...options }),
    setTabViewMode: (change) => sendToTabOwner(change.tabId, 'ui:setTabViewMode', change),
    setPaneTitle: (tabId, leafId, title) =>
      sendToTabOwner(tabId, 'ui:setPaneTitle', { tabId, leafId, title }),
    closeTerminal: (tabId) => sendToTabOwner(tabId, 'ui:closeTerminal', { kind: 'tab', tabId }),
    closeTerminalPane: (tabId, leafId, _worktreeId, equalize) =>
      sendToTabOwner(tabId, 'ui:closeTerminal', { kind: 'pane', tabId, leafId, equalize })
  }
}
