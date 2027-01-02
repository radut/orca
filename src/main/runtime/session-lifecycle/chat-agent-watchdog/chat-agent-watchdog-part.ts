import { HOST_RESTART_REFUSALS } from '../projection/pane-agent-restart-for-client'
import { AgentSuspensions } from './agent-suspensions'
import type { AgentProcessIdentity } from '#shared/agent-status/process/agent-process-presence'
import { isTuiAgent } from '#shared/agent-launch/catalog/tui-agent-config'
import { isResumableTuiAgent } from '#shared/agent-session/lifecycle/agent-session-resume'
import { isRemoteRuntimePtyId } from '#shared/remote-runtime/remote-runtime-pty-id'
import { heldLaunchConfig } from '../../terminal/launch/launch-evidence'
import { getAppEnvironment } from '#shared/app-lifecycle/app-environment'
import type { ChatAgentWatchdogState } from '#shared/native-chat/agent-presence/chat-agent-watchdog-policy'
import type { RuntimeTerminalAgentStatus } from '#shared/terminal/runtime/runtime-terminal-contracts'
import { ChatAgentWatchdog } from './chat-agent-watchdog'
import { isChatAgentSuspension } from '#shared/native-chat/agent-presence/chat-agent-watchdog-policy'
import { stopMomentNow, type StopMoment } from './agent-process-start-order'
import type {
  ChatAgentRestartOutcome,
  ChatAgentWatchdogPane,
  ChatAgentWatchdogRecord
} from './chat-agent-watchdog-types'
import { readKernelOomKillSince } from './chat-agent-oom-probe'
import { isLocalPtyCensusComplete } from '../../../memory/local-pty-census'
import { ChatAgentHistoryKeeper } from './chat-agent-history-keeper'
import { chatTabPaneKey } from './chat-tab-pane-key'
import type { RuntimePtyWorktreeRecord } from '../../terminal/records/runtime-terminal-state-records'
import { ChatAgentHeadlessHydration } from './chat-agent-headless-hydration'
import { sessionFilesPresent } from './chat-agent-session-file-check'
import { requestChatAgentRestartInWindow } from './chat-agent-window-restart'
import { cancelRestartOnSession } from './chat-agent-restart-cancels'
import type { PaneAgentRestartResult } from '#shared/native-chat/agent-presence/pane-agent-restart-contract'
import type { ChatAgentWatch, ChatAgentWatchdogDeps } from './chat-agent-watchdog-contract'
import { chatAgentClientRestartCheck } from './chat-agent-client-restart'
import {
  loadChatAgentWatchdogRecords,
  saveChatAgentWatchdogRecords
} from './chat-agent-watchdog-store'

const HEARTBEAT_MS = 10_000

/** Every chat pane's agent is watched on the host itself, so a headless server notices and resumes a
 *  killed agent with no window or phone attached. */
export class ChatAgentWatchdogPart implements ChatAgentWatch {
  private chatAgentWatchdogInstance: ChatAgentWatchdog | null = null
  private chatAgentHistory: ChatAgentHistoryKeeper | null = null
  private chatAgentHeartbeat: ReturnType<typeof setTimeout> | null = null
  /** Settles once the last run's records are loaded, so no read or send answers before them. */
  private chatAgentWatchdogLoaded: Promise<void> = Promise.resolve()
  private readonly chatAgentHydration = new ChatAgentHeadlessHydration()

  readonly suspensions: AgentSuspensions

  constructor(private readonly deps: ChatAgentWatchdogDeps) {
    this.suspensions = new AgentSuspensions({
      ...deps,
      onResumed: (ptyId) => this.chatAgentWatchdogInstance?.finishes.forget(ptyId),
      onExited: (ptyId) => this.chatAgentWatchdogInstance?.finishes.endSuspension(ptyId, Date.now())
    })
  }

  notePtyRegistered(): void {
    this.kickChatAgentHeartbeat()
  }

  /** Inventory files a terminal that survived a host restart here, not through a registration. */
  notePtyWorkspaceAssigned(pty: RuntimePtyWorktreeRecord): void {
    this.chatAgentHydration.note(pty)
    this.kickChatAgentHeartbeat()
  }

  noteShellCommandFinished(ptyId: string, exitCode: number | null, markedAt: StopMoment): void {
    this.suspensions.noteFinished(ptyId, exitCode, markedAt)
    this.chatAgentWatchdogInstance?.noteCommandFinished(ptyId, exitCode)
  }

  /** Only a stop's mark is dated: its moment orders a later agent's start against the stop. */
  finishMarkMoment(exitCode: number | null): StopMoment {
    return isChatAgentSuspension(exitCode) ? stopMomentNow() : {}
  }

  async withChatAgentState(
    handle: string,
    status: RuntimeTerminalAgentStatus
  ): Promise<RuntimeTerminalAgentStatus> {
    const ptyId = this.deps.records.resolveLiveLeafForHandle(handle)?.ptyId
    const held =
      ptyId && (await this.suspensions.isSuspended(ptyId)) ? { suspended: true as const } : {}
    const chatAgent = await this.chatAgentStateForHandle(handle)
    return chatAgent ? { ...status, ...held, chatAgent } : { ...status, ...held }
  }

  /** A window's own chat pane, which it names by pane key rather than by terminal handle. The launch recipe comes
   *  without its env, which never leaves the host: a Resume keeps the model and flags after Orca restarted. */
  async chatAgentStateForPaneKey(paneKey: string): Promise<ChatAgentWatchdogState | null> {
    const record = (await this.loadedChatAgentWatchdog())?.recordOf(paneKey)
    if (!record) {
      return null
    }
    const state = (await this.chatAgentHistory?.describe(paneKey, record.state)) ?? record.state
    return record.launchConfig
      ? { ...state, launchConfig: { ...record.launchConfig, agentEnv: {} } }
      : state
  }

  async chatAgentStateForHandle(handle: string): Promise<ChatAgentWatchdogState | null> {
    const watchdog = await this.loadedChatAgentWatchdog()
    const paneKey = this.chatAgentPaneKeyForHandle(handle)
    const state = paneKey ? watchdog?.recordOf(paneKey)?.state : null
    return state && paneKey
      ? ((await this.chatAgentHistory?.describe(paneKey, state)) ?? state)
      : null
  }

  /** Orca's saved history of a chat, for a restart that carries it into a new session. */
  async chatAgentSavedHistory(target: {
    paneKey?: string
    terminal?: string
    /** The conversation the person chose; another one's text is not returned. */
    sessionId?: string
  }): Promise<string | null> {
    const watchdog = await this.loadedChatAgentWatchdog()
    const paneKey = target.terminal
      ? this.chatAgentPaneKeyForHandle(target.terminal)
      : target.paneKey
    const state = paneKey ? watchdog?.recordOf(paneKey)?.state : null
    return paneKey &&
      state &&
      (target.sessionId === undefined || state.sessionId === target.sessionId)
      ? ((await this.chatAgentHistory?.savedText(paneKey, state)) ?? null)
      : null
  }

  /** What a Resume of this chat's agent names when the caller knows no session: the saved one and its recipe. */
  async chatAgentResumeRecord(handle: string): Promise<ChatAgentWatchdogRecord | null> {
    const paneKey = this.chatAgentPaneKeyForHandle(handle)
    return (paneKey && (await this.loadedChatAgentWatchdog())?.recordOf(paneKey)) || null
  }

  hostPaneRestartRefusal(pty: RuntimePtyWorktreeRecord, id: string | null) {
    const pane = this.chatAgentPaneForPty(pty.ptyId)
    return this.loadedChatAgentWatchdog().then((w) => chatAgentClientRestartCheck(w, pane, id))
  }

  /** The watchdog once the last run's records are in: a read or cancel before them would miss a saved exit. */
  private async loadedChatAgentWatchdog(): Promise<ChatAgentWatchdog | null> {
    const watchdog = this.startChatAgentWatchdog()
    this.kickChatAgentHeartbeat()
    await this.chatAgentWatchdogLoaded
    return watchdog
  }

  private chatAgentPaneKeyForHandle(handle: string): string | null {
    const ptyId = this.deps.records.resolveLiveLeafForHandle(handle)?.ptyId
    return (ptyId ? this.chatAgentPaneForPty(ptyId)?.paneKey : null) ?? null
  }

  /** A chat send must not reach a shell: refused when this pane's agent is known gone, or just found gone. */
  async chatSendRefusal(
    handle: string,
    chatInput: true | undefined
  ): Promise<'agent-exited' | undefined> {
    if (chatInput !== true) {
      return undefined
    }
    const watchdog = await this.loadedChatAgentWatchdog()
    const ptyId = this.deps.records.resolveLiveLeafForHandle(handle)?.ptyId
    const pane = ptyId ? this.chatAgentPaneForPty(ptyId) : null
    return pane && watchdog && (await watchdog.confirmGone(pane)) ? 'agent-exited' : undefined
  }

  isPaneAgentSuspended(ptyId: string): Promise<boolean> {
    return this.suspensions.isSuspended(ptyId)
  }

  noteShellCommandFinishing(ptyId: string): void {
    this.suspensions.noteFinishing(ptyId)
  }

  noteShellCommandStarted(ptyId: string): void {
    this.suspensions.noteCommandStarted(ptyId)
  }

  beforeWorkerAgentExit(paneKey: string): (endedProcess?: AgentProcessIdentity) => void {
    const endedSession = this.suspensions.paneConversation(paneKey)
    return (endedProcess) =>
      this.suspensions.noteWorkerAgentExit(paneKey, endedProcess, endedSession)
  }

  notePtyExit(ptyId: string): void {
    this.suspensions.forget(ptyId)
  }

  /** The user chose an action on the exit notice: no automatic resume may race it. With `sessionId`, only
   *  while the chat is still on that conversation. */
  async cancelChatAgentAutoRestart(handle: string, sessionId?: string): Promise<void> {
    const paneKey = this.chatAgentPaneKeyForHandle(handle)
    if (paneKey) {
      await this.cancelChatAgentAutoRestartForPaneKey(paneKey, sessionId)
    }
  }

  async cancelChatAgentAutoRestartForPaneKey(paneKey: string, sessionId?: string): Promise<void> {
    const watchdog = await this.loadedChatAgentWatchdog()
    if (watchdog) {
      cancelRestartOnSession(watchdog, paneKey, sessionId)
    }
  }

  private startChatAgentWatchdog(): ChatAgentWatchdog | null {
    if (this.chatAgentWatchdogInstance) {
      return this.chatAgentWatchdogInstance
    }
    let userDataPath: string
    try {
      userDataPath = getAppEnvironment().getPath('userData')
    } catch {
      // No app environment (unit tests): nothing to watch or persist.
      return null
    }
    const history = new ChatAgentHistoryKeeper(userDataPath)
    this.chatAgentHistory = history
    const watchdog = new ChatAgentWatchdog({
      listChatPanes: () => this.listChatAgentPanes(),
      censusComplete: isLocalPtyCensusComplete,
      readForeground: (ptyId, agent) =>
        this.suspensions.readAgentForeground(ptyId, agent, watchdog.finishes.isSuspended(ptyId)),
      readExactForeground: (ptyId, agent) =>
        this.deps.agents.readCommandMarkForeground(ptyId, agent),
      readOomKill: readKernelOomKillSince,
      restart: (pane, record, stillWanted) => this.restartChatAgentPane(pane, record, stillWanted),
      autoRestartEnabled: () =>
        this.deps.host.store?.getSettings?.()?.nativeChatAgentAutoRestart !== false,
      save: (records) =>
        history.persist(records.keys(), () => saveChatAgentWatchdogRecords(userDataPath, records)),
      publish: (paneKey, state) => history.noteState(paneKey, state),
      now: () => Date.now(),
      schedule: (run, delayMs) => {
        const timer = setTimeout(run, delayMs)
        timer.unref?.()
        return () => clearTimeout(timer)
      }
    })
    this.chatAgentWatchdogInstance = watchdog
    this.chatAgentWatchdogLoaded = loadChatAgentWatchdogRecords(userDataPath).then((saved) => {
      // An unreadable file leaves which chats are closed unknown: nothing is restored or treated as closed.
      if (saved) {
        watchdog.restore(saved)
        history.markRecordsRestored()
      }
      this.kickChatAgentHeartbeat()
    })
    return watchdog
  }

  /** The heartbeat runs while any chat pane or record exists and stops when there is none; a pane registration, a
   *  chat's read or send, or a headless boot (which restores PTYs without registerPty) starts it again. */
  kickChatAgentHeartbeat(): void {
    const watchdog = this.startChatAgentWatchdog()
    if (!watchdog || this.chatAgentHeartbeat) {
      return
    }
    const beat = (): void => {
      void watchdog.tick().then(() => {
        this.chatAgentHeartbeat = null
        if (!watchdog.isIdle()) {
          this.kickChatAgentHeartbeat()
        }
      })
    }
    this.chatAgentHeartbeat = setTimeout(beat, HEARTBEAT_MS)
    this.chatAgentHeartbeat.unref?.()
  }

  private chatAgentPaneForPty(ptyId: string): ChatAgentWatchdogPane | null {
    return this.listChatAgentPanes().find((pane) => pane.ptyId === ptyId) ?? null
  }

  /** Local panes shown as chats whose agent is known: SSH and paired-server panes are their own host's. */
  private listChatAgentPanes(): ChatAgentWatchdogPane[] {
    const panes: ChatAgentWatchdogPane[] = []
    this.hydrateChatAgentWorktrees()
    for (const { tabs } of this.deps.tabs.mobileSessionTabsByWorktree.values()) {
      for (const tab of tabs) {
        if (tab.type !== 'terminal' || tab.viewMode !== 'chat' || !tab.ptyId) {
          continue
        }
        const pty = this.deps.records.ptysById.get(tab.ptyId)
        if (!pty?.connected || pty.connectionId !== null || isRemoteRuntimePtyId(tab.ptyId)) {
          continue
        }
        // Keyed by the chat tab's own tab and leaf: stable across restarts, where a reattached terminal's pane
        // binding is missing or differs until a client binds it.
        const paneKey =
          chatTabPaneKey(tab.parentTabId, tab.leafId) ?? this.deps.records.paneOfPty(pty).paneKey
        if (!paneKey) {
          continue
        }
        const rows = this.deps.agents.getAgentStatusRowsForPane(paneKey)
        const evidence = pty.launchEvidence
        // After an Orca restart an exited agent left no launch or status: its saved record still names it.
        const agent =
          tab.launchAgent ??
          (evidence?.kind === 'held' ? evidence.agent : undefined) ??
          rows.map((row) => row.agentType).find(isTuiAgent) ??
          this.chatAgentWatchdogInstance?.recordOf(paneKey)?.state.agent
        if (!agent || !isTuiAgent(agent)) {
          continue
        }
        const row = rows.find((candidate) => candidate.agentType === agent)
        const launchConfig = heldLaunchConfig(pty, agent)
        panes.push({
          paneKey,
          ptyId: tab.ptyId,
          agent,
          sessionId: row?.providerSession?.id ?? null,
          ...(row?.providerSession?.transcriptPath
            ? { transcriptPath: row.providerSession.transcriptPath }
            : {}),
          ...(launchConfig ? { launchConfig } : {})
        })
      }
    }
    return panes
  }

  /** A headless host fills its tab list only when a client asks for it; after an Orca restart with nothing
   *  attached, the watchdog asks for every workspace that has a live terminal here, as a client's list would. */
  private hydrateChatAgentWorktrees(): void {
    const due = this.chatAgentHydration.takeDue(
      (ptyId) => this.deps.records.ptysById.get(ptyId),
      (worktreeId) => this.deps.tabs.mobileSessionTabsByWorktree.has(worktreeId)
    )
    for (const worktreeId of due) {
      this.deps.tabs.hydrateHeadlessMobileSessionTabsFromWorkspaceSession(worktreeId, {
        allowAttachedWindow: true,
        onlyRuntimeOwnedTerminals: true
      })
      this.deps.tabs.hydrateHeadlessMobileSessionTabsFromWorkspaceSession(worktreeId)
    }
  }

  private async restartChatAgentInWindow(
    pane: ChatAgentWatchdogPane,
    record: ChatAgentWatchdogRecord
  ): Promise<PaneAgentRestartResult | null> {
    // A serve host has no window: the host restarts the pane itself.
    const windowId = this.deps.window.graphAuthority.liveWindowId()
    if (windowId === null) {
      return null
    }
    return requestChatAgentRestartInWindow(windowId, pane, record)
  }

  private async restartChatAgentPane(
    pane: ChatAgentWatchdogPane,
    record: ChatAgentWatchdogRecord,
    stillWanted: () => boolean
  ): Promise<ChatAgentRestartOutcome> {
    const pty = this.deps.records.ptysById.get(pane.ptyId)
    if (!pty || !isResumableTuiAgent(pane.agent)) {
      return { ok: false, reason: 'no_resume' }
    }
    // A window that shows the pane restarts it there, as its Resume button does; the host restarts the rest.
    if (!stillWanted()) {
      return { ok: false, reason: 'held_elsewhere' }
    }
    const viaWindow = await this.restartChatAgentInWindow(pane, record)
    if (viaWindow) {
      return viaWindow.ok ? { ok: true } : { ok: false, reason: viaWindow.reason }
    }
    const providerSession = this.deps.restarts.paneAgentRestartSession(pty, pane.agent, {
      sessionId: record.state.sessionId,
      transcriptPath: record.state.transcriptPath ?? null
    })
    if (!providerSession) {
      return { ok: false, reason: 'no_resume' }
    }
    // A missing history file is a session the agent cannot resume: the user picks a restart with history.
    const savedPath =
      providerSession.id === record.state.sessionId ? record.state.transcriptPath : undefined
    if (!(await sessionFilesPresent([providerSession.transcriptPath, savedPath]))) {
      return { ok: false, reason: 'no_resume' }
    }
    const result = await this.deps.restarts.restartAgentPaneInPlace(
      pane.ptyId,
      {
        agent: pane.agent,
        providerSession,
        keepLaunchModel: true,
        ...(record.launchConfig ? { launchConfig: record.launchConfig } : {})
      },
      stillWanted
    )
    return result.ok ? { ok: true } : { ok: false, reason: HOST_RESTART_REFUSALS[result.reason] }
  }
}
