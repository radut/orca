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
    }
  ) => Promise<AgentSessionMutationResult<AgentSessionSendResult>>
}

/** One id per card and time, so a send retried after a crash is the same operation. */
export function scheduledSendOperationId(sessionId: string, messageId: string, at: number): string {
  const entropy = createHash('sha256').update(`${sessionId}\0${messageId}`).digest('hex')
  return `${String(at).padStart(13, '0')}-${entropy.slice(0, 32)}`
}

function withTimeout(work: Promise<void>, ms: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('timed out')), ms)
    timer.unref?.()
  })
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer))
}

/** Sends held cards at their time on the usage-limit sweep's timer; never a second queue. */
export function createScheduledSendRelease(deps: ScheduledSendReleaseDeps) {
  let lastScan = 0
  let nextDue = Number.POSITIVE_INFINITY
  let running = false

  /** Decides inside the chat's lane, holding or releasing there; only a send is left to the caller. */
  const decide = async (send: JournalScheduledSend, at: number, missed: boolean) => {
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
      return null
    }
    const fence = deps.fence(sessionId)
    if (missed || !deps.chatOpen(sessionId) || fence === undefined) {
      await journal.queuedMessages.hold({
        messageIds: [messageId],
        reason: scheduledSendHoldReason(at, true)
      })
      return null
    }
    if (!deps.agentBusy(sessionId) && !(await deps.usageLimited(sessionId))) {
      return { fence }
    }
    // Waits its turn like any queued message: after the running turn, or past the usage limit.
    await journal.queuedMessages.steerWhenReady(messageId, true)
    return null
  }

  const release = async (send: JournalScheduledSend, at: number, missed: boolean) => {
    const { sessionId, messageId } = send
    const sendable = await deps.serialize(sessionId, () => decide(send, at, missed))
    if (sendable) {
      const { fence } = sendable
      const fields = { messageId }
      const sent = await deps.queuedMessageSend(SCHEDULED_SEND_CALLER, {
        envelope: {
          sessionId,
          clientOperationId: scheduledSendOperationId(sessionId, messageId, at),
          expectedRuntimeFence: fence,
          payloadFingerprint: structuredAgentSessionPayloadFingerprint({
            method: 'agentSession.queuedMessageSend',
            sessionId,
            fields
          })
        },
        ...fields
      })
      if (sent.ok) {
        return
      }
      deps.logger.warn('a message set for later could not be sent now; it waits in the queue', {
        scope: 'scheduled-send',
        sessionId,
        refusal: sent.refusal.code
      })
      await deps.serialize(sessionId, async () => {
        const journal = (await deps.openConversation(sessionId))?.journal
        const card = await journal?.queuedMessages.get(messageId)
        if (journal && card?.state === 'waiting' && card.holdReason === send.holdReason) {
          await journal.queuedMessages.steerWhenReady(messageId, true)
        }
      })
    }
  }

  const scan = async (): Promise<void> => {
    const now = deps.now()
    if (
      deps.database.readOnly ||
      deps.settling() ||
      (now < nextDue && now - lastScan < SCHEDULED_SEND_SCAN_MS)
    ) {
      return
    }
    lastScan = now
    const result = await deps.database.readers.database({ kind: 'scheduled-sends' })
    if (result.kind !== 'scheduled-sends') {
      throw new Error('journal reader returned no scheduled sends')
    }
    nextDue = Number.POSITIVE_INFINITY
    for (const send of result.sends) {
      const hold = readScheduledSendHold(send.holdReason)
      if (!hold) {
        continue
      }
      const due = scheduledSendDue(hold, deps.now())
      if (due === 'wait') {
        nextDue = Math.min(nextDue, hold.at)
        continue
      }
      try {
        await withTimeout(release(send, hold.at, due === 'missed'), SCHEDULED_SEND_RELEASE_MS)
      } catch (error) {
        deps.logger.warn('releasing a message set for later failed', {
          scope: 'scheduled-send',
          sessionId: send.sessionId,
          error
        })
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
          deps.logger.warn('reading messages set for later failed', {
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
