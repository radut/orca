import type { RuntimeMobileTerminalTheme } from '../../../../../src/shared/remote-runtime/session-graph/runtime-mobile-session-tab-contracts'

export type TerminalRecord = {
  handle: string
  title: string
  terminalTheme?: RuntimeMobileTerminalTheme
  isActive: boolean
  /** From `terminal.list`; parked and proven-absent leaves report false. */
  connected?: boolean
  /** From `terminal.list`; a live PTY with no leaf, so it never appears as a tab. */
  orphaned?: boolean
  /** From `terminal.list`; the host's own pane identity, which tab snapshots never carry. */
  agentIdentity?: string
}
