import { useCallback, useMemo } from 'react'
import { useAppViewExternalStore } from '@/store/retained-views/app-state-view'
import { structuredAgentSessionTargetForHost } from '@/runtime/native-chat/session-ownership/structured-agent-session-owner'
import { getStructuredAgentSessionStatusFeed } from '@/runtime/native-chat/status/structured-agent-session-status-feed'
import { chatPaneKeySessionId } from '#shared/agent-session/view/chat-pane-address'
import type { AgentSessionStatusSummary } from '#shared/agent-session/agent-session-wire'
import { getWorktreeExecutionHostId } from '#shared/execution-host/execution-host'
import type { SidebarThread } from '../thread-record'

type ChatThread = Pick<SidebarThread, 'paneKey' | 'worktree' | 'repo'>

/** One field of the chat's summary on the feed of the host that runs it. */
function useChatStatusField<T>(
  thread: ChatThread,
  enabled: boolean,
  read: (summary: AgentSessionStatusSummary | undefined) => T
): T {
  const sessionId = enabled ? chatPaneKeySessionId(thread.paneKey) : null
  const hostId = getWorktreeExecutionHostId(thread.worktree, thread.repo ?? undefined)
  const feed = useMemo(() => {
    const target = sessionId ? structuredAgentSessionTargetForHost(hostId) : null
    return target && getStructuredAgentSessionStatusFeed(target)
  }, [hostId, sessionId])
  // Not activated here: the app keeps every open chat's host feed running.
  const subscribe = useCallback(
    (listener: () => void) =>
      feed && sessionId ? feed.subscribeSession(sessionId, listener) : () => {},
    [feed, sessionId]
  )
  return useAppViewExternalStore(subscribe, () =>
    read(feed && sessionId ? feed.getSnapshot().get(sessionId) : undefined)
  )
}

/** Whether a failed chat stopped at its usage limit; its status row says only that it failed. */
export function useChatHitUsageLimit(thread: SidebarThread, failed: boolean): boolean {
  return useChatStatusField(thread, failed, (summary) => Boolean(summary?.usageLimitContinue))
}

/** When a usage-limited chat continues, or its limit resets; undefined when the host knows neither. */
export function useChatUsageLimitResetAt(thread: ChatThread): number | undefined {
  return useChatStatusField(thread, true, (summary) => {
    const cut = summary?.usageLimitContinue
    const at = cut ? (cut.continueAt ?? cut.resetsAt) : undefined
    return at !== undefined && Number.isFinite(at) ? at : undefined
  })
}
