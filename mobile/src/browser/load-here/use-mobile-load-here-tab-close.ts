import { useEffect, useRef } from 'react'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import type { MobileSessionTab } from '../../session/tabs/mobile-session-tabs'
import { sessionTabClose } from '../../session/tabs/mobile-session-tab-write-operations'
import { isLoadHerePage, unmarkLoadHerePage } from './mobile-load-here-pages'

function loadHerePageOf(worktreeId: string, tab: MobileSessionTab | null): string | null {
  return tab?.type === 'browser' && isLoadHerePage(worktreeId, tab.browserPageId)
    ? tab.browserPageId
    : null
}

/** A Load here page closes, and the host wipes its sign-in, once the phone moves to another tab or leaves. */
export function useMobileLoadHereTabClose({
  worktreeId,
  client,
  activeSessionTab,
  handleCloseSessionTab
}: {
  worktreeId: string
  client: RpcClient | null
  activeSessionTab: MobileSessionTab | null
  handleCloseSessionTab: (tab: MobileSessionTab) => Promise<boolean>
}): void {
  const latest = useRef({ worktreeId, client, activeSessionTab, handleCloseSessionTab })
  latest.current = { worktreeId, client, activeSessionTab, handleCloseSessionTab }
  const shownRef = useRef<MobileSessionTab | null>(null)
  const activeId = activeSessionTab?.id ?? null

  useEffect(() => {
    const { activeSessionTab: active } = latest.current
    const shown = shownRef.current
    // No tab while the list refreshes is not leaving.
    if (active === null) {
      return
    }
    shownRef.current = loadHerePageOf(worktreeId, active) ? active : null
    const left = shown ? loadHerePageOf(worktreeId, shown) : null
    if (shown && left && shown.id !== active.id) {
      unmarkLoadHerePage(worktreeId, left)
      void latest.current.handleCloseSessionTab(shown)
    }
  }, [activeId, worktreeId])

  useEffect(
    () => () => {
      const shown = shownRef.current
      const { client: rpc } = latest.current
      const left = shown ? loadHerePageOf(worktreeId, shown) : null
      if (!shown || !left || !rpc) {
        return
      }
      unmarkLoadHerePage(worktreeId, left)
      void sessionTabClose
        .request(rpc, { worktree: `id:${worktreeId}`, tabId: shown.id, reason: 'user' })
        .catch(() => {})
    },
    [worktreeId]
  )
}
