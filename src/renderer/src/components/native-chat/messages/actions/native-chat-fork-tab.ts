import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import { subscribeAppStoreKeys } from '@/store/use-app-store-keys'
import { activateAndRevealWorktree } from '@/lib/workspace/activation/worktree-activation'
import {
  findStructuredLaunchTab,
  openStructuredAgentSessionProvisionalTab
} from '@/lib/agent-session/launch/structured-agent-session-launch-surface'
import { retryStructuredAgentSessionLaunch } from '@/lib/agent-session/launch/structured-agent-session-launch'
import {
  getStructuredLaunchStateBySessionId,
  subscribeStructuredAgentLaunchStatus
} from '@/lib/agent-session/launch/structured-agent-session-launch-state-store'
import type { StructuredLaunchSurfaceAddress } from '@/lib/agent-session/launch/structured-agent-session-launch-record'
import { resolveWebSessionVisibleTabId } from '@/runtime/web-session-tabs-sync/navigation/web-session-focus-intent'
import type { ExecutionHostId } from '../../../../../../shared/execution-host/execution-host'
import type { TuiAgent } from '../../../../../../shared/agent-launch/catalog/tui-agent'
import {
  forgetNativeChatPendingFork,
  readNativeChatPendingFork,
  showNativeChatPendingFork,
  updateNativeChatPendingFork,
  type NativeChatPendingFork
} from './native-chat-fork-pending'

export type NativeChatForkTabChat = {
  worktreeId: string
  sessionId: string
  executionHostId: ExecutionHostId
  agent: TuiAgent
}

/** Opens the fork's tab at the click, showing what it copies until its chat exists; null when the
 *  layout can't take it, so the caller says so another way. */
export function openNativeChatForkTab(
  chat: NativeChatForkTabChat,
  surfaceAddress: StructuredLaunchSurfaceAddress,
  shown: Omit<NativeChatPendingFork, 'failure' | 'retry'>
): string | null {
  const state = useAppStore.getState()
  // Only the click selects it; a finished fork never pulls you back to it.
  const activate = state.activeWorktreeId === chat.worktreeId
  let tabId: string
  try {
    tabId = openStructuredAgentSessionProvisionalTab({
      ...chat,
      targetGroupId: surfaceAddress.targetGroupId,
      // A paired server's chat has no reserved slot, so it opens right after its source.
      ...(chat.executionHostId === 'local'
        ? {}
        : { afterTabId: surfaceAddress.precedingTabIds.at(-1) }),
      activate,
      ...(shown.name ? { label: shown.name } : {})
    }).id
  } catch (error) {
    console.warn('[native-chat-fork] the fork tab could not open', error)
    return null
  }
  showNativeChatPendingFork(chat.sessionId, shown)
  watchForkTab(chat.sessionId, tabId, shown.name)
  return tabId
}

/** The host lists a chat it is still making under its agent's name; the tab keeps the fork's until
 *  the chat exists and takes the name itself. Closing the tab drops what it showed. */
function watchForkTab(sessionId: string, tabId: string, name: string | undefined): void {
  let drawn = false
  const hold = (): void => {
    const state = useAppStore.getState()
    const tab = state.getTab(tabId)
    if (drawn && !tab) {
      forgetNativeChatPendingFork(sessionId)
    }
    if (!readNativeChatPendingFork(sessionId)) {
      stop()
      return
    }
    drawn ||= tab !== null
    if (tab && name && tab.label !== name) {
      state.setTabLabel(tabId, name)
    }
  }
  const stop = subscribeAppStoreKeys(['unifiedTabsByWorktree'], hold)
  hold()
}

/** Whether the person is looking at the fork's tab now. */
function forkTabVisible(chat: NativeChatForkTabChat): boolean {
  const state = useAppStore.getState()
  const tab = findStructuredLaunchTab(chat)
  return (
    tab !== null &&
    state.activeWorktreeId === chat.worktreeId &&
    resolveWebSessionVisibleTabId(state, chat.worktreeId) === tab.id
  )
}

export function showNativeChatForkTab(chat: NativeChatForkTabChat): void {
  const tab = findStructuredLaunchTab(chat)
  if (!tab) {
    return
  }
  if (useAppStore.getState().activeWorktreeId !== chat.worktreeId) {
    activateAndRevealWorktree(chat.worktreeId, { sidebarRevealBehavior: 'auto' })
  }
  const state = useAppStore.getState()
  state.focusGroup(chat.worktreeId, tab.groupId)
  state.activateTab(tab.id, { worktreeId: chat.worktreeId })
  state.setActiveTabType('agent-session', chat.worktreeId)
}

/** The fork is ready: its tab drops the copy it showed and, unless you're on it, a toast says so. */
export function settleNativeChatForkTabReady(chat: NativeChatForkTabChat, name: string): void {
  forgetNativeChatPendingFork(chat.sessionId)
  if (forkTabVisible(chat) || !findStructuredLaunchTab(chat)) {
    return
  }
  toast.success(translate('components.native-chat.fork.ready', '{{name}} is ready', { name }), {
    action: {
      label: translate('components.native-chat.fork.open', 'Open'),
      onClick: () => showNativeChatForkTab(chat)
    }
  })
}

/** The fork failed: its tab keeps the reason with Retry; false when there's no tab to keep it. */
export function failNativeChatForkTab(
  chat: NativeChatForkTabChat,
  failure: string,
  onRetried: (settled: Promise<unknown>) => void
): boolean {
  if (!findStructuredLaunchTab(chat)) {
    forgetNativeChatPendingFork(chat.sessionId)
    return false
  }
  updateNativeChatPendingFork(chat.sessionId, {
    failure,
    retry: () => void retryStructuredAgentSessionLaunch(chat.worktreeId, chat.sessionId)
  })
  // Any restart counts: this Retry, the chat's own Retry line, or a message sent from its composer.
  const failed = getStructuredLaunchStateBySessionId(chat.sessionId)?.promise
  const stop = subscribeStructuredAgentLaunchStatus(() => {
    if (!readNativeChatPendingFork(chat.sessionId)) {
      stop()
      return
    }
    const state = getStructuredLaunchStateBySessionId(chat.sessionId)
    if (!state || state.promise === failed || state.callers.outcome !== 'pending') {
      return
    }
    stop()
    updateNativeChatPendingFork(chat.sessionId, { failure: undefined })
    onRetried(state.promise)
  })
  return true
}
