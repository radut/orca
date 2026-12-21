import type { PtyPaneStartup } from '../pty-connection/startup/pty-pane-startup'
import type { TerminalEndedAgent } from '../agent-exit/terminal-ended-agent'

export type PaneProcessExit = {
  paneId: number
  reason: 'git-bash-console-capacity' | 'ended' | 'agent-terminal-ended'
  startup: PtyPaneStartup
  /** Set for 'agent-terminal-ended': the agent whose conversation the pane offers back, and the exit code. */
  endedAgent?: TerminalEndedAgent & { exitCode: number }
}
