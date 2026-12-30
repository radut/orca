import { randomUUID } from 'node:crypto'
import { getAppEnvironment } from '../../../../shared/app-lifecycle/app-environment'
import { isTerminalHandle } from '../../../../shared/terminal/terminal-handle-prefix'
import { chatPaneKey } from '../../../../shared/agent-session/view/chat-pane-address'
import type { AgentStatusIpcPayload } from '../../../../shared/agent-status/contracts/agent-status-ipc-payload'
import { AGENT_CONVERSATION_REFUSAL_CODES as CODES } from '../../../../shared/agent-conversations/agent-conversation-contracts'
import {
  CHAT_HEARTBEAT_DEFAULT_EVERY_MS,
  CHAT_HEARTBEAT_DEFAULT_MESSAGE,
  type ChatHeartbeat,
  type ChatHeartbeatSetInput,
  type ChatHeartbeatSetResult,
  type ChatHeartbeatStopReason
} from '../../../../shared/native-chat/chat-heartbeat/chat-heartbeat-contract'
import { isChatHeartbeatDue } from '../../../../shared/native-chat/chat-heartbeat/chat-heartbeat-beat-decision'
import { agentHookServer } from '../../../agent-hooks/server/agent-hook-server'
import { getStructuredAgentSessionHost } from '../../../native-chat/agent-session-wire/host/structured-agent-session-registry'
import {
  resolveAgentConversation,
  type ResolvedAgentConversation
} from '../../agent-conversations/agent-conversation-address'
import { AgentConversationRefusal } from '../../agent-conversations/agent-conversation-refusal'
import { resolveLineageRunningSession } from '../../orchestration/addressing/session-lineage/structured-session-lineage'
import { mintAgentSessionOperationId } from '../../orchestration/mailbox/structured-pointer/structured-pointer-operation-id'
import { sendAgentTurn } from '../../orchestration/turn-delivery/send-agent-turn'
import { sendRestartContinuePrompt } from '../../orchestration/workers/restart-resume/restart-continue-prompt'
import type { ChatHeartbeats, ChatHeartbeatsDeps } from './chat-heartbeats-contract'
import { loadChatHeartbeats, saveChatHeartbeats } from './chat-heartbeat-store'

const TICK_MS = 30_000
// A chat this host has not known for a day is gone; a brief record-store outage is not.
const GONE_AFTER_MS = 24 * 60 * 60_000

type ChatHeartbeatPlace =
  | { kind: 'chat'; row: AgentStatusIpcPayload; sessionId: string }
  | { kind: 'terminal'; row: AgentStatusIpcPayload; handle: string; ptyId: string | null }

/** Heartbeats nudge an existing chat or terminal agent with a message each time it has sat idle
 *  for an interval, on the host that runs it, so they keep going with no window or phone open. */
export class ChatHeartbeatsPart implements ChatHeartbeats {
  private readonly chatHeartbeats = new Map<string, ChatHeartbeat>()
  private readonly chatHeartbeatsBeating = new Set<string>()
  private readonly chatHeartbeatsUnknownSince = new Map<string, number>()
  private chatHeartbeatsLoaded: Promise<string | null> | null = null
  private chatHeartbeatTimer: ReturnType<typeof setTimeout> | null = null

  constructor(private readonly deps: ChatHeartbeatsDeps) {
    // Heartbeats saved before a restart resume without waiting for a client to ask.
    const timer = setTimeout(() => void this.loadChatHeartbeatRecords(), 0)
    timer.unref?.()
  }

  async listChatHeartbeats(chat?: string): Promise<ChatHeartbeat[]> {
    await this.loadChatHeartbeatRecords()
    if (chat === undefined) {
      return [...this.chatHeartbeats.values()]
    }
    const heartbeat = this.chatHeartbeats.get(
      (await this.resolveChatHeartbeatTarget(chat)).orcaSessionId
    )
    return heartbeat ? [heartbeat] : []
  }

  async setChatHeartbeat(input: ChatHeartbeatSetInput): Promise<ChatHeartbeatSetResult> {
    const userDataPath = await this.loadChatHeartbeatRecords()
    const resolved = await this.resolveChatHeartbeatTarget(input.chat)
    const id = resolved.orcaSessionId
    if (input.off) {
      const existed = this.chatHeartbeats.delete(id)
      this.saveChatHeartbeatRecords(userDataPath)
      return { heartbeat: null, stopped: existed ? (input.byAgent ? 'agent' : 'owner') : null }
    }
    const current = this.chatHeartbeats.get(id)
    const heartbeat: ChatHeartbeat = {
      orcaSessionId: id,
      everyMs: input.everyMs ?? current?.everyMs ?? CHAT_HEARTBEAT_DEFAULT_EVERY_MS,
      message: input.message ?? current?.message ?? CHAT_HEARTBEAT_DEFAULT_MESSAGE,
      maxBeats: input.maxBeats !== undefined ? input.maxBeats : (current?.maxBeats ?? null),
      ...(resolved.kind === 'chat'
        ? { chatSessionId: this.chatHeartbeatRunningSession(resolved) ?? resolved.record.sessionId }
        : {}),
      // A changed heartbeat starts over: its count and first interval run from now.
      beats: 0,
      lastBeatAt: null,
      startedAt: Date.now()
    }
    this.chatHeartbeats.set(id, heartbeat)
    this.saveChatHeartbeatRecords(userDataPath)
    this.armChatHeartbeatTick()
    return { heartbeat }
  }

  private loadChatHeartbeatRecords(): Promise<string | null> {
    this.chatHeartbeatsLoaded ??= (async () => {
      let userDataPath: string
      try {
        userDataPath = getAppEnvironment().getPath('userData')
      } catch {
        // No app environment (unit tests): nothing to persist.
        return null
      }
      for (const [id, heartbeat] of (await loadChatHeartbeats(userDataPath)) ?? []) {
        this.chatHeartbeats.set(id, heartbeat)
      }
      this.armChatHeartbeatTick()
      return userDataPath
    })()
    return this.chatHeartbeatsLoaded
  }

  private saveChatHeartbeatRecords(userDataPath: string | null): void {
    if (userDataPath) {
      saveChatHeartbeats(userDataPath, this.chatHeartbeats)
    }
  }

  private stopChatHeartbeat(id: string, reason: ChatHeartbeatStopReason): void {
    if (this.chatHeartbeats.delete(id)) {
      console.info(`[chat-heartbeat] stopped ${id}: ${reason}`)
      void this.loadChatHeartbeatRecords().then((path) => this.saveChatHeartbeatRecords(path))
    }
  }

  /** Runs while any heartbeat exists; setting one starts it again. */
  private armChatHeartbeatTick(): void {
    if (this.chatHeartbeatTimer || this.chatHeartbeats.size === 0) {
      return
    }
    this.chatHeartbeatTimer = setTimeout(() => {
      void this.tickChatHeartbeats().finally(() => {
        this.chatHeartbeatTimer = null
        this.armChatHeartbeatTick()
      })
    }, TICK_MS)
    this.chatHeartbeatTimer.unref?.()
  }

  /** Each beat runs on its own: a slow send never holds back another chat's beat. */
  private async tickChatHeartbeats(): Promise<void> {
    for (const heartbeat of this.chatHeartbeats.values()) {
      void this.beatChatHeartbeat(heartbeat).catch((error: unknown) => {
        console.warn(`[chat-heartbeat] beat for ${heartbeat.orcaSessionId} failed`, error)
      })
    }
  }

  private async beatChatHeartbeat(heartbeat: ChatHeartbeat): Promise<void> {
    const id = heartbeat.orcaSessionId
    if (this.chatHeartbeatsBeating.has(id)) {
      return
    }
    this.chatHeartbeatsBeating.add(id)
    try {
      let resolved: ResolvedAgentConversation
      try {
        resolved = await resolveAgentConversation(this.deps.host, id)
        this.chatHeartbeatsUnknownSince.delete(id)
      } catch (error) {
        if (error instanceof AgentConversationRefusal && error.code === CODES.unknown) {
          const since = this.chatHeartbeatsUnknownSince.get(id) ?? Date.now()
          this.chatHeartbeatsUnknownSince.set(id, since)
          if (Date.now() - since >= GONE_AFTER_MS) {
            this.chatHeartbeatsUnknownSince.delete(id)
            this.stopChatHeartbeat(id, 'chat-gone')
          }
        }
        return
      }
      const place = await this.chatHeartbeatPlace(resolved)
      const now = Date.now()
      const due = isChatHeartbeatDue({
        heartbeat,
        agent: place?.row ?? null,
        // Never type over a person's draft, an open dialog or a permission prompt in a terminal.
        inputHeld:
          place?.kind === 'terminal' &&
          (!place.ptyId || !this.deps.mail.isAgentSettledForDelivery(place.ptyId)),
        now
      })
      // Settings changed or it stopped while this beat was being judged.
      if (!place || !due || this.chatHeartbeats.get(id) !== heartbeat) {
        return
      }
      const sent = await this.sendChatHeartbeat(place, heartbeat.message)
      if (this.chatHeartbeats.get(id) !== heartbeat) {
        return
      }
      if (sent === 'withheld') {
        // Its Enter was held for a dialog or typing, leaving the text in the prompt: stop rather
        // than let the person's next keys join it unseen, or hold every later beat on that draft.
        this.stopChatHeartbeat(id, 'input-held')
        return
      }
      const next: ChatHeartbeat = {
        ...heartbeat,
        beats: heartbeat.beats + (sent === 'sent' ? 1 : 0),
        lastBeatAt: now,
        ...(place.kind === 'chat' ? { chatSessionId: place.sessionId } : {})
      }
      if (next.maxBeats !== null && next.beats >= next.maxBeats) {
        this.stopChatHeartbeat(id, 'max-beats')
        return
      }
      this.chatHeartbeats.set(id, next)
      this.saveChatHeartbeatRecords(await this.loadChatHeartbeatRecords())
    } finally {
      this.chatHeartbeatsBeating.delete(id)
    }
  }

  /** A refused send waits an interval before the next try. */
  private async sendChatHeartbeat(
    place: ChatHeartbeatPlace,
    message: string
  ): Promise<'sent' | 'refused' | 'withheld'> {
    if (place.kind === 'terminal') {
      const sent = await sendRestartContinuePrompt(
        this.deps.host.service.parts.input,
        place.handle,
        message,
        randomUUID()
      )
      return typeof sent === 'object' ? 'withheld' : sent ? 'sent' : 'refused'
    }
    await this.deps.chatHost.ensureStructuredAgentSessionHost()
    const host = getStructuredAgentSessionHost()
    if (!host) {
      return 'refused'
    }
    const writable = host.deps.store.requireWritableRecord(place.sessionId)
    const outcome = await sendAgentTurn({
      kind: 'structured-session',
      host,
      sessionId: place.sessionId,
      callerKey: `chat-heartbeat:${place.sessionId}`,
      admissionOnly: true,
      turn: {
        body: { kind: 'message', role: 'user', blocks: [{ type: 'text', text: message }] },
        operationId: mintAgentSessionOperationId(Date.now()),
        expectedRuntimeFence: writable.lease.runtimeFence,
        // Behind any running turn or question, never into the composer.
        delivery: 'queue'
      }
    })
    if (outcome.kind === 'refused') {
      console.warn(`[chat-heartbeat] ${place.sessionId} refused: ${outcome.refusal.code}`)
      return 'refused'
    }
    return 'sent'
  }

  private chatHeartbeatRunningSession(
    resolved: Extract<ResolvedAgentConversation, { kind: 'chat' }>
  ): string | null {
    const running = resolveLineageRunningSession(resolved.store, resolved.record.sessionId)
    return running.kind === 'here' ? running.sessionId : null
  }

  /** The agent's live status row where it runs now on this host; null when it is not open here. */
  private async chatHeartbeatPlace(
    resolved: ResolvedAgentConversation
  ): Promise<ChatHeartbeatPlace | null> {
    if (resolved.kind === 'chat') {
      const sessionId = this.chatHeartbeatRunningSession(resolved)
      const row = sessionId
        ? agentHookServer
            .getPublicStatusSnapshotForPane(chatPaneKey(sessionId))
            .find((status) => status.structuredHost !== undefined)
        : undefined
      return row && sessionId ? { kind: 'chat', row, sessionId } : null
    }
    for (const place of (await agentHookServer.terminalAgentPlaces(resolved.orcaSessionId)) ?? []) {
      // The pane's current handle: a row's stamped one may name a terminal since replaced.
      const handle = this.deps.records.getTerminalHandleForPaneKey(place.paneKey)
      const row = agentHookServer
        .getPublicStatusSnapshotForPane(place.paneKey, handle)
        .find((status) => status.orcaSessionId === resolved.orcaSessionId)
      if (row && handle) {
        return {
          kind: 'terminal',
          row,
          handle,
          ptyId: this.deps.records.getTerminalPtyIdForHandle(handle)
        }
      }
    }
    return null
  }

  /** An Orca session ID, or a terminal handle named by the agent running in it now. */
  private async resolveChatHeartbeatTarget(chat: string): Promise<ResolvedAgentConversation> {
    let id = chat.trim()
    if (isTerminalHandle(id)) {
      const record = this.deps.records.handles.get(id)
      const agentId = record
        ? agentHookServer
            .getPublicStatusSnapshotForPane(`${record.tabId}:${record.leafId}`, id)
            .find((status) => status.orcaSessionId)?.orcaSessionId
        : undefined
      if (!agentId) {
        throw new AgentConversationRefusal(
          CODES.unknown,
          `No agent with an Orca session ID runs in terminal ${id}. Start the agent there first.`
        )
      }
      id = agentId
    }
    const resolved = await resolveAgentConversation(this.deps.host, id)
    if (resolved.kind === 'chat' && resolved.record.sessionId.startsWith('bot-group-')) {
      throw new AgentConversationRefusal(
        CODES.unavailable,
        `Chat ${resolved.orcaSessionId} belongs to a bot group, which takes its turns from the group.`
      )
    }
    return resolved
  }
}
