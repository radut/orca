import { createHash } from 'node:crypto'
import type {
  AgentSessionMutationResult,
  AgentSessionSendResult
} from '../../../../shared/agent-session/agent-session-wire'
import { structuredAgentSessionPayloadFingerprint } from '../../../../shared/agent-session/lifecycle/operations/structured-agent-session-mutation'
import {
  readScheduledSendHold,
  scheduledSendDue,
  scheduledSendHoldReason
} from '../../../../shared/agent-session/requests/agent-session-scheduled-send'
import {
  memoryHoldReason,
  readMemoryHold
} from '../../../../shared/agent-session/requests/agent-session-memory-hold'
import type { QueuedMessageHoldReason } from '../../agent-session-journal/queued-messages/queued-message-table'
import type { LowMemoryGate } from './structured-agent-session-low-memory-gate'
import type { JournalScheduledSend } from '../../agent-session-journal/chat-reads/journal-sql-scheduled-sends'
import type { JournalSqlDatabase } from '../../agent-session-journal/database/journal-sql-database'
import type { SqlAgentSessionJournal } from '../../agent-session-journal/store/journal-sql-store'
import type { StructuredAgentSessionCaller } from '../host/structured-agent-session-host-types'
import type { StructuredAgentSessionLogger } from '../host/structured-agent-session-logger'

/** Rescans this often even when nothing is due, so a newly set time is seen within a minute. */
const SCHEDULED_SEND_SCAN_MS = 60_000
/** A release still open after this stops holding the sweep; its send id keeps a late finish single. */
const SCHEDULED_SEND_RELEASE_MS = 60_000
const SCHEDULED_SEND_CALLER: StructuredAgentSessionCaller = { callerKey: 'host:scheduled-send' }

export type ScheduledSendReleaseDeps = {
  database: Pick<JournalSqlDatabase, 'readOnly' | 'readers'>
  logger: Pick<StructuredAgentSessionLogger, 'warn'>
  now: () => number
  /** Restart leases still reconciling: sends wait for them, as the other restart recovery does. */
  settling: () => boolean
  /** The chat is open as a tab or in the background; a closed chat never wakes for it. */
  chatOpen: (sessionId: string) => boolean
  fence: (sessionId: string) => number | undefined
  /** Starting or running a turn: the message goes after it, as any queued one. */
  agentBusy: (sessionId: string) => boolean
  usageLimited: (sessionId: string) => Promise<boolean>
  memory: LowMemoryGate
  /** The chat's mutation lane: a person's edit, new time or Send never interleaves a release. */
  serialize: <T>(sessionId: string, task: () => Promise<T>) => Promise<T>
  /** Opens the chat from inside its lane. */
  openConversation: (sessionId: string) => Promise<{ journal: SqlAgentSessionJournal } | null>
  queuedMessageSend: (
    caller: StructuredAgentSessionCaller,
    params: {
      envelope: {
        sessionId: string
        clientOperationId: string
        expectedRuntimeFence: number
        payloadFingerprint: string
      }
      messageId: string
      expectHoldReason: string
    }
  ) => Promise<AgentSessionMutationResult<AgentSessionSendResult>>
}

/** One id per card and time, so a send retried after a crash is the same operation. */
export function scheduledSendOperationId(sessionId: string, messageId: string, at: number): string {
  const entropy = createHash('sha256').update(`${sessionId}\0${messageId}`).digest('hex')
  return `${String(at).padStart(13, '0')}-${entropy.slice(0, 32)}`
}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('timed out')), ms)
    timer.unref?.()
  })
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer))
}

type HeldSend = JournalScheduledSend & {
  /** Seeds the send's operation id: the scheduled time, or when memory held it. */
  at: number
  /** Its time came: closed chats mark it missed, and low memory holds it again. */
  scheduled: boolean
}

/** Sends held cards on the usage-limit sweep's timer: scheduled ones at their time, memory-held
 *  ones oldest first once memory recovers. Never a second queue. */
export function createScheduledSendRelease(deps: ScheduledSendReleaseDeps) {
  let lastScan = 0
  let nextDue = Number.POSITIVE_INFINITY
  let memoryHeld = false
  let running = false

  /** Decides inside the chat's lane, holding or releasing there; only a send is left to the caller.
   *  `skip` leaves the card as it was. */
  const decide = async (
    send: HeldSend,
    missed: boolean
  ): Promise<{ fence: number } | 'done' | 'skip'> => {
    const { sessionId, messageId } = send
    const journal = (await deps.openConversation(sessionId))?.journal
    const card = await journal?.queuedMessages.get(messageId)
    // Read again in the lane: an edit, a new time or a Send may have won. An open edit waits.
    if (
      !journal ||
      card?.state !== 'waiting' ||
      card.holdReason !== send.holdReason ||
      (await journal.queuedMessages.editHeld(messageId))
    ) {
      return 'skip'
    }
    const hold = (reason: QueuedMessageHoldReason) =>
      journal.queuedMessages.hold({ messageIds: [messageId], reason })
    const fence = deps.fence(sessionId)
    const reachable = deps.chatOpen(sessionId) && fence !== undefined
    if (send.scheduled && (missed || !reachable)) {
      await hold(scheduledSendHoldReason(send.at, true))
      return 'done'
    }
    // A closed chat keeps its memory hold, and its words, until it opens again.
    if (!reachable || fence === undefined) {
      return 'skip'
    }
    if (!deps.agentBusy(sessionId) && !(await deps.usageLimited(sessionId))) {
      // A send now would start or wake the agent, which low memory puts off.
      if (send.scheduled && deps.memory.holdsNewWork()) {
        await hold(memoryHoldReason(deps.now()))
        return 'done'
      }
      return { fence }
    }
    // Waits its turn like any queued message: after the running turn, or past the usage limit.
    await journal.queuedMessages.steerWhenReady(messageId, true)
    return 'done'
  }

  /** True when the card moved on: sent, queued to drain, or held again. */
  const release = async (send: HeldSend, missed = false): Promise<boolean> => {
    const { sessionId, messageId } = send
    const sendable = await deps.serialize(sessionId, () => decide(send, missed))
    if (typeof sendable !== 'object') {
      return sendable === 'done'
    }
    const fields = { messageId }
    const sent = await deps.queuedMessageSend(SCHEDULED_SEND_CALLER, {
      envelope: {
        sessionId,
        clientOperationId: scheduledSendOperationId(sessionId, messageId, send.at),
        expectedRuntimeFence: sendable.fence,
        payloadFingerprint: structuredAgentSessionPayloadFingerprint({
          method: 'agentSession.queuedMessageSend',
          sessionId,
          fields
        })
      },
      ...fields,
      expectHoldReason: send.holdReason
    })
    if (sent.ok) {
      return true
    }
    deps.logger.warn('a held message could not be sent now; it waits in the queue', {
      scope: 'scheduled-send',
      sessionId,
      refusal: sent.refusal.code
    })
    await deps.serialize(sessionId, async () => {
      const journal = (await deps.openConversation(sessionId))?.journal
      const card = await journal?.queuedMessages.get(messageId)
      if (
        journal &&
        card?.state === 'waiting' &&
        card.holdReason === send.holdReason &&
        !(await journal.queuedMessages.editHeld(messageId))
      ) {
        await journal.queuedMessages.steerWhenReady(messageId, true)
      }
    })
    return true
  }

  const attempt = async (send: HeldSend, missed?: boolean): Promise<boolean> => {
    try {
      return await withTimeout(release(send, missed), SCHEDULED_SEND_RELEASE_MS)
    } catch (error) {
      deps.logger.warn('releasing a held message failed', {
        scope: 'scheduled-send',
        sessionId: send.sessionId,
        error
      })
      return false
    }
  }

  const scan = async (): Promise<void> => {
    await deps.memory.sample()
    const now = deps.now()
    const releasesMemory = memoryHeld && deps.memory.releasesHeld()
    if (
      deps.database.readOnly ||
      deps.settling() ||
      (now < nextDue && now - lastScan < SCHEDULED_SEND_SCAN_MS && !releasesMemory)
    ) {
      return
    }
    lastScan = now
    const result = await deps.database.readers.database({ kind: 'scheduled-sends' })
    if (result.kind !== 'scheduled-sends') {
      throw new Error('journal reader returned no scheduled sends')
    }
    nextDue = Number.POSITIVE_INFINITY
    const waitingForMemory: HeldSend[] = []
    for (const send of result.sends) {
      const memory = readMemoryHold(send.holdReason)
      if (memory) {
        waitingForMemory.push({ ...send, at: memory.since, scheduled: false })
      }
      const hold = readScheduledSendHold(send.holdReason)
      const due = hold ? scheduledSendDue(hold, deps.now()) : 'wait'
      if (hold && due === 'wait') {
        nextDue = Math.min(nextDue, hold.at)
      } else if (hold) {
        await attempt({ ...send, at: hold.at, scheduled: true }, due === 'missed')
      }
    }
    memoryHeld = waitingForMemory.length > 0
    if (!memoryHeld) {
      return
    }
    // Scheduled releases above may have taken a while: read memory again before deciding.
    await deps.memory.sample()
    // One at a time, oldest first; a card that cannot go now (open edit, closed chat) is passed.
    for (const send of waitingForMemory.sort((a, b) => a.at - b.at)) {
      if (!deps.memory.releasesHeld() || (await attempt(send))) {
        return
      }
    }
  }

  return {
    tick(): void {
      if (running) {
        return
      }
      running = true
      void scan()
        .catch((error: unknown) =>
          deps.logger.warn('reading held messages failed', {
            scope: 'scheduled-send',
            error
          })
        )
        .finally(() => {
          running = false
        })
    }
  }
}
