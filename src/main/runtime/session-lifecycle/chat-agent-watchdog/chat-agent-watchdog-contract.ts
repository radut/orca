import type { PaneAgents } from '../../agent-session/status/pane-agents-contract'
import type { RuntimeHost } from '../../construction/runtime-host-contract'
import type { SessionTabLists } from '../../session-tabs/publication/session-tab-lists-contract'
import type { PtyHost } from '../../terminal/lifecycle/pty-host-contract'
import type { TerminalRecords } from '../../terminal/records/terminal-records-contract'
import type { RuntimePtyWorktreeRecord } from '../../terminal/records/runtime-terminal-state-records'
import type { RuntimeWindow } from '../../window-ownership/runtime-window-contract'
import type { PaneRestarts } from '../pane-restarts-contract'
import type { ChatAgentWatchdogState } from '../../../../shared/native-chat/agent-presence/chat-agent-watchdog-policy'
import type { AgentProcessIdentity } from '../../../../shared/agent-status/process/agent-process-presence'
import type { RuntimeTerminalAgentStatus } from '../../../../shared/terminal/runtime/runtime-terminal-contracts'
import type { ChatAgentWatchdogRecord } from './chat-agent-watchdog-types'
import type { PaneAgentRestartRefusal } from '../../../../shared/native-chat/agent-presence/pane-agent-restart-contract'
import type { StopMoment } from './agent-process-start-order'

/** Watches every chat pane's agent on the host, so a killed agent is noticed and resumed with nothing attached. */
export type ChatAgentWatch = {
  /** A pane registered: the heartbeat runs while any chat pane exists. */
  notePtyRegistered(): void
  /** A pane joined a workspace: a headless host lists that workspace's tabs for the watchdog. */
  notePtyWorkspaceAssigned(pty: RuntimePtyWorktreeRecord): void
  /** A shell in this pane finished a command; the watchdog reads it as its agent's exit. */
  noteShellCommandFinished(ptyId: string, exitCode: number | null, markedAt: StopMoment): void
  /** When a finish mark arrived, read as it arrives: a stop's moment orders a later agent's start against it. */
  finishMarkMoment(exitCode: number | null): StopMoment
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
  isPaneAgentSuspended(ptyId: string): Promise<boolean>
  /** Checked inside a client restart's stop guard, so an agent that returns or is suspended meanwhile is still refused. */
  hostPaneRestartRefusal(
    pty: RuntimePtyWorktreeRecord,
    sessionId: string | null
  ): Promise<() => PaneAgentRestartRefusal | null>
  /** A finish mark is about to retire the launch that names the pane's agent. */
  noteShellCommandFinishing(ptyId: string): void
  /** A command began in front of the shell: a stopped agent may be back (`fg`). */
  noteShellCommandStarted(ptyId: string): void
  /** The hook server proved the pane's agent gone, which ends a stop it held. Read before the exit retires the
   *  pane's row, so the stop is matched against the conversation that ended; call the result after. */
  beforeWorkerAgentExit(paneKey: string): (endedProcess?: AgentProcessIdentity) => void
  notePtyExit(ptyId: string): void
}

export type ChatAgentWatchdogDeps = {
  window: RuntimeWindow
  host: RuntimeHost
  records: TerminalRecords
  agents: PaneAgents
  ptyHost: PtyHost
  tabs: SessionTabLists
  restarts: PaneRestarts
}
