import type { MobileSessionTerminalCreateActionsModel } from '../terminal/session/creation/use-mobile-session-terminal-create-actions'

/** Load here: reopen a desktop-drawn page on the host in a jar of its own, signed in with that desktop's cookies. */
export type MobileBrowserLoadFrom = {
  browserPageId: string
  onCookies: (copied: number | null) => void
}

export type MobileCreateBrowser = (
  rawUrl?: string,
  profileId?: string,
  loadFrom?: MobileBrowserLoadFrom
) => Promise<boolean>

/** What the content create actions read from the terminal create model. */
export type MobileSessionContentCreateActionsScope = Pick<
  MobileSessionTerminalCreateActionsModel,
  | 'worktreeId'
  | 'client'
  | 'tabSwitchSeqRef'
  | 'setCreatingBrowser'
  | 'creatingMarkdown'
  | 'setCreatingMarkdown'
  | 'setCreateError'
  | 'pendingBrowserFocusPageIdRef'
  | 'sessionTabsRef'
  | 'switchSessionTabRef'
  | 'handleCreateBrowserRef'
  | 'browserScreencastSupportedRef'
  | 'scheduleDelayedAction'
  | 'showToast'
  | 'fetchSessionTabs'
  | 'fetchPendingBrowserSessionTabs'
>
