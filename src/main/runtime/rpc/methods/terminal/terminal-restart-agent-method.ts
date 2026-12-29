import { defineMethod } from '../../core'
import {
  TerminalChatAgentState,
  TerminalRestartAgent
} from '../../../../../shared/rpc-contract/terminal/terminal-viewport-schemas-params'
import { getRuntimeDesktopSurface } from '../../../construction/runtime-desktop-surface'
import type {
  PaneAgentRestartReply,
  PaneAgentRestartResult
} from '../../../../../shared/native-chat/agent-presence/pane-agent-restart-contract'

const PANE_AGENT_RESTART_TIMEOUT_MS = 15_000

// A window restarts a pane it has mounted, as an account switch does; any other pane the host restarts.
export const TERMINAL_RESTART_AGENT_METHODS = [
  // A chat's watchdog verdict, by a window's pane key or a client's terminal handle; also stops automatic resumes.
  defineMethod({
    name: 'terminal.chatAgentState',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'execution-host', teammate: 'refused' },
    params: TerminalChatAgentState,
    handler: async (params, { runtime }) => {
      if (params.cancelRestart) {
        if (params.terminal) {
          await runtime.parts.chatAgentWatchdog.cancelChatAgentAutoRestart(params.terminal)
        } else if (params.paneKey) {
          await runtime.parts.chatAgentWatchdog.cancelChatAgentAutoRestartForPaneKey(params.paneKey)
        }
      }
      const chatAgent = params.terminal
        ? await runtime.parts.chatAgentWatchdog.chatAgentStateForHandle(params.terminal)
        : await runtime.parts.chatAgentWatchdog.chatAgentStateForPaneKey(params.paneKey ?? '')
      return params.history
        ? {
            chatAgent,
            history: await runtime.parts.chatAgentWatchdog.chatAgentSavedHistory(params)
          }
        : { chatAgent }
    }
  }),
  defineMethod({
    name: 'terminal.restartAgent',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'execution-host', teammate: 'refused' },
    params: TerminalRestartAgent,
    handler: async (params, { runtime }): Promise<{ restart: PaneAgentRestartResult }> => {
      const paneKey = runtime.parts.records.getLiveTerminalPaneKey(params.terminal)
      // The user's own Resume or Start new replaces any automatic resume still waiting to run.
      await runtime.parts.chatAgentWatchdog.cancelChatAgentAutoRestart(params.terminal)
      if (!paneKey) {
        return { restart: { ok: false, reason: 'pane_unavailable' } }
      }
      // After an Orca restart the chat may know no session: the watchdog's saved one and its recipe stand in.
      const record = await runtime.parts.chatAgentWatchdog.chatAgentResumeRecord(params.terminal)
      const saved = record?.state.agent === params.agent ? record : null
      const sessionId =
        params.sessionId ?? (params.mode === 'resume' ? saved?.state.sessionId : null) ?? null
      // A fresh start keeps the agent's recipe too; a resume only that session's.
      const request = {
        mode: params.mode,
        agent: params.agent,
        sessionId,
        transcriptPath: params.transcriptPath,
        ...(saved?.launchConfig && (params.mode === 'fresh' || saved.state.sessionId === sessionId)
          ? { launchConfig: saved.launchConfig }
          : {})
      }
      let windowId: number | null = null
      try {
        windowId = runtime.parts.window.graphAuthority.requireLiveWindowId()
      } catch {
        // A serve host has no window: it restarts the pane itself.
      }
      if (windowId !== null) {
        const reply = await getRuntimeDesktopSurface().requestRenderer<PaneAgentRestartReply>(
          windowId,
          {
            channel: 'terminal:requestPaneAgentRestart',
            replyChannel: 'terminal:paneAgentRestartReply',
            payload: { paneKey, ...request },
            timeoutMs: PANE_AGENT_RESTART_TIMEOUT_MS,
            timeoutMessage: 'Agent restart timed out'
          }
        )
        if (reply.result.ok || reply.result.reason !== 'pane_unavailable') {
          return { restart: reply.result }
        }
      }
      return {
        restart: await runtime.parts.restarts.restartPaneAgentOnHost(params.terminal, request)
      }
    }
  })
]
