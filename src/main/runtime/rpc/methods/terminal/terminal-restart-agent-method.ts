import { defineMethod } from '../../core'
import {
  TerminalChatAgentState,
  TerminalRestartAgent
} from '#shared/rpc-contract/terminal/terminal-viewport-schemas-params'
import { getRuntimeDesktopSurface } from '../../../construction/runtime-desktop-surface'
import type {
  PaneAgentRestartReply,
  PaneAgentRestartResult,
  PaneAgentRestartTerminal
} from '#shared/native-chat/agent-presence/pane-agent-restart-contract'
import type { ChatAgentWatchdogState } from '#shared/native-chat/agent-presence/chat-agent-watchdog-policy'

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
      const watchdog = runtime.parts.chatAgentWatchdog
      const stateNow = (): Promise<ChatAgentWatchdogState | null> =>
        params.terminal
          ? watchdog.chatAgentStateForHandle(params.terminal)
          : watchdog.chatAgentStateForPaneKey(params.paneKey ?? '')
      if (params.sessionId !== undefined) {
        // Another recovery moved the chat to a different conversation: neither its retries nor its text are this one's.
        const before = await stateNow()
        if (before?.sessionId !== params.sessionId) {
          return params.history ? { chatAgent: before, history: null } : { chatAgent: before }
        }
      }
      // A restart with history that finds none is never sent, so it leaves the automatic resumes running.
      const history = params.history ? await watchdog.chatAgentSavedHistory(params) : undefined
      if (params.cancelRestart && history !== null) {
        if (params.terminal) {
          await watchdog.cancelChatAgentAutoRestart(params.terminal, params.sessionId)
        } else if (params.paneKey) {
          await watchdog.cancelChatAgentAutoRestartForPaneKey(params.paneKey, params.sessionId)
        }
      }
      const chatAgent = await stateNow()
      return history === undefined ? { chatAgent } : { chatAgent, history }
    }
  }),
  defineMethod({
    name: 'terminal.restartAgent',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'execution-host', teammate: 'refused' },
    params: TerminalRestartAgent,
    handler: async (params, { runtime }): Promise<{ restart: PaneAgentRestartResult }> => {
      // The terminal is taken with the pane, before any await: the restart is for this one, not whatever runs
      // there once it acts.
      const paneKey = runtime.parts.records.getLiveTerminalPaneKey(params.terminal)
      const livePtyId = paneKey
        ? runtime.parts.records.resolveLiveLeafForHandle(params.terminal)?.ptyId
        : null
      // Null too: a pane that had no terminal is not restarted once it has one.
      const expectedTerminal: PaneAgentRestartTerminal | null = paneKey
        ? { ptyId: livePtyId ?? null }
        : null
      // Read before awaiting: a pane that got a new terminal meanwhile is not restarted again.
      const ptyId = runtime.parts.records.resolveLiveLeafForHandle(params.terminal)?.ptyId
      // The user's own Resume or Start new replaces any automatic resume still waiting to run.
      await runtime.parts.chatAgentWatchdog.cancelChatAgentAutoRestart(params.terminal)
      // A pane with no terminal before the await carries no identity to check, so a terminal started meanwhile refuses here.
      const startedMeanwhile =
        !ptyId && runtime.parts.records.resolveLiveLeafForHandle(params.terminal)?.ptyId
      if (!paneKey || startedMeanwhile) {
        return { restart: { ok: false, reason: 'pane_unavailable' } }
      }
      // After an Orca restart the chat may know no session: the watchdog's saved one and its recipe stand in.
      const record = await runtime.parts.chatAgentWatchdog.chatAgentResumeRecord(params.terminal)
      const saved = record?.state.agent === params.agent ? record : null
      const sessionId =
        params.sessionId ?? (params.mode === 'resume' ? saved?.state.sessionId : null) ?? null
      const sameSession = saved?.state.sessionId === sessionId ? saved : null
      // A fresh start keeps the agent's recipe too; a resume only that session's.
      const request = {
        mode: params.mode,
        agent: params.agent,
        sessionId,
        // Some agents resume only from their session file, which a phone does not know.
        transcriptPath: params.transcriptPath ?? sameSession?.state.transcriptPath ?? null,
        ...(saved?.launchConfig && (params.mode === 'fresh' || sameSession)
          ? { launchConfig: saved.launchConfig }
          : {}),
        ...(expectedTerminal ? { expectedTerminal } : {})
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
            payload: { paneKey, ...(ptyId ? { ptyId } : {}), ...request },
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
