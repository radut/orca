import type { PaneAgents } from '../../agent-session/status/pane-agents-contract'
import type { RuntimeHost } from '../../construction/runtime-host-contract'
import type { SessionTabLists } from '../../session-tabs/publication/session-tab-lists-contract'
import type { TerminalRecords } from '../../terminal/records/terminal-records-contract'
import type { RuntimePtyWorktreeRecord } from '../../terminal/records/runtime-terminal-state-records'
import type { RuntimeWindow } from '../../window-ownership/runtime-window-contract'
import type { PaneRestarts } from '../pane-restarts-contract'
import type { ChatAgentWatchdogState } from '../../../../shared/native-chat/agent-presence/chat-agent-watchdog-policy'
import type { RuntimeTerminalAgentStatus } from '../../../../shared/terminal/runtime/runtime-terminal-contracts'
import type { ChatAgentWatchdogRecord } from './chat-agent-watchdog-types'

/** Watches every chat pane's agent on the host, so a killed agent is noticed and resumed with nothing attached. */
export type ChatAgentWatch = {
  /** A pane registered: the heartbeat runs while any chat pane exists. */
  notePtyRegistered(): void
  /** A pane joined a workspace: a headless host lists that workspace's tabs for the watchdog. */
  notePtyWorkspaceAssigned(pty: RuntimePtyWorktreeRecord): void
  /** A shell in this pane finished a command; the watchdog reads it as its agent's exit. */
  noteShellCommandFinished(ptyId: string, exitCode: number | null): void
  /** The terminal's agent status with its chat's watchdog verdict. */
  withChatAgentState(
    handle: string,
    status: RuntimeTerminalAgentStatus
  ): Promise<RuntimeTerminalAgentStatus>
  chatAgentStateForPaneKey(paneKey: string): Promise<ChatAgentWatchdogState | null>
  chatAgentStateForHandle(handle: string): Promise<ChatAgentWatchdogState | null>
  chatAgentSavedHistory(target: { paneKey?: string; terminal?: string }): Promise<string | null>
  chatAgentResumeRecord(handle: string): Promise<ChatAgentWatchdogRecord | null>
  chatSendRefusal(handle: string, chatInput: true | undefined): Promise<'agent-exited' | undefined>
  cancelChatAgentAutoRestart(handle: string, sessionId?: string): Promise<void>
  cancelChatAgentAutoRestartForPaneKey(paneKey: string, sessionId?: string): Promise<void>
  /** A Ctrl+Z'd agent still holds its session until `fg`: a Resume would run it twice. */
  isPaneAgentSuspended(ptyId: string): boolean
}

export type ChatAgentWatchdogDeps = {
  window: RuntimeWindow
  host: RuntimeHost
  records: TerminalRecords
  agents: PaneAgents
  tabs: SessionTabLists
  restarts: PaneRestarts
}
