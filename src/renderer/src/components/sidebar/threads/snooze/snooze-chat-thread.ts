import { useCallback } from 'react'
import { chatPaneKey } from '#shared/agent-session/view/chat-pane-address'
import { useUnifiedThreads, type UnifiedThreads } from '../unified/unified-threads-store'

const listedThread = ({ actions, threads, snoozedPanes }: UnifiedThreads, paneKey: string) => {
  const thread = snoozedPanes.has(paneKey)
    ? undefined
    : threads.find((row) => row.paneKey === paneKey)
  return actions && thread && !thread.plainTerminal ? { actions, thread } : null
}

/** Snoozes the chat's own thread row; undefined while the thread list does not offer one. */
export function useSnoozeChatThread(
  sessionId: string,
  enabled: boolean
): ((until: number) => void) | undefined {
  const paneKey = chatPaneKey(sessionId)
  const listed = useUnifiedThreads((state) => enabled && !!listedThread(state, paneKey))
  const snooze = useCallback(
    (until: number) => {
      const found = listedThread(useUnifiedThreads.getState(), paneKey)
      if (found) {
        void found.actions.snooze(found.thread, until)
      }
    },
    [paneKey]
  )
  return listed ? snooze : undefined
}
