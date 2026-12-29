import type { PtyPaneStartup } from '../pty-connection/startup/pty-pane-startup'
import type { TerminalEndedAgent } from '../agent-exit/terminal-ended-agent'

export type PaneProcessExit = {
  paneId: number
  /** `input-closed`: the program may still run, but it takes no more input. */
  reason: 'git-bash-console-capacity' | 'ended' | 'input-closed' | 'agent-terminal-ended'
  startup: PtyPaneStartup
  /** The PTY whose input closed; its exit retires the card. */
  ptyId?: string
  /** Kept instead of removed: each refused write reports closed input again. */
  dismissed?: true
  /** Set for 'agent-terminal-ended': the agent whose conversation the pane offers back, and the exit code. */
  endedAgent?: TerminalEndedAgent & { exitCode: number }
}
