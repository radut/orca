import { useLayoutEffect, useMemo, useRef } from 'react'
import type { MobileCodeBlockRunTerminalView } from '../components/markdown/blocks/mobile-code-block-run'
import type { MobileSessionTab } from './tabs/mobile-session-tabs'

type TabScope = {
  sessionTabs: readonly MobileSessionTab[]
  activeSessionTab: MobileSessionTab | null
  switchSessionTab: (tab: MobileSessionTab) => void
}

/** A running code block's Interact: its terminal opens as any terminal tab does here, with the
 *  terminal keyboard and accessory bar; when the run ends the chat it came from comes back. */
export function useMobileCodeBlockRunTerminalView(scope: TabScope): MobileCodeBlockRunTerminalView {
  const latest = useRef(scope)
  useLayoutEffect(() => {
    latest.current = scope
  })
  // Run handle → the tab Interact left.
  const returns = useRef(new Map<string, string>())
  return useMemo(() => {
    const runTab = (handle: string) =>
      latest.current.sessionTabs.find((tab) => tab.type === 'terminal' && tab.terminal === handle)
    return {
      open: (handle) => {
        const tab = runTab(handle)
        if (!tab) {
          return false
        }
        const from = latest.current.activeSessionTab
        if (from && from.id !== tab.id) {
          returns.current.set(handle, from.id)
        }
        latest.current.switchSessionTab(tab)
        return true
      },
      returnFrom: (handle) => {
        const fromId = returns.current.get(handle)
        returns.current.delete(handle)
        const { activeSessionTab, sessionTabs, switchSessionTab } = latest.current
        const from = sessionTabs.find((tab) => tab.id === fromId)
        const run = runTab(handle)
        if (from && run && activeSessionTab?.id === run.id) {
          switchSessionTab(from)
        }
      }
    }
  }, [])
}
