import type { StructuredAgentSessionStatusFeedDeps } from '../observations/structured-agent-session-status-feed-deps'
import { START_REFUSAL_RESUMABLE } from '../../../../shared/agent-session/failures/agent-session-start-refusal-resumable'
import type { StructuredAgentSessionAttachContext } from '../acquisition/structured-agent-session-attach-context'
import { resumeStructuredQueue } from '../delivery/structured-agent-session-queued-pause'
import { structuredAgentSessionConversationFence } from '../host/structured-agent-session-provider-child'
import type {
  StructuredAgentSessionHostDeps,
  StructuredAgentSessionHostSession
} from '../host/structured-agent-session-host-types'
import { startStructuredAgentSessionAgentForOperation } from '../startup/structured-agent-session-agent-start'
import {
  StructuredAgentSessionResurrection,
  type StructuredAgentSessionResurrectionTry
} from './structured-agent-session-resurrection'

const SWEEP_FIRST_MS = 15_000
const SWEEP_EVERY_MS = 30 * 60_000

/** Bring back chats whose agent is down; absent: never. `enabled` gates the automatic tries only. */
export type HostChatResurrectionSetting = {
  enabled: () => boolean
  subscribe?: (changed: () => void) => () => void
  /** Installed by the host: its word on a chat whose status was just read. */
  observe?: StructuredAgentSessionStatusFeedDeps['resurrection']
}

/** The host's collaborators this needs. */
export type HostResurrectionCollaborators = {
  deps: StructuredAgentSessionHostDeps
  now: () => number
  lifetime: { conversation: (sessionId: string) => Promise<StructuredAgentSessionHostSession> }
  serialize: <T>(sessionId: string, task: () => Promise<T>) => Promise<T>
  clientDelivery: { publishStatus: (sessionId: string) => void }
}

type HostResurrectionSurface = {
  deps: StructuredAgentSessionHostDeps
  now: () => number
  conversation: (sessionId: string) => Promise<StructuredAgentSessionHostSession>
  attachContext: () => StructuredAgentSessionAttachContext
  serialize: <T>(sessionId: string, task: () => Promise<T>) => Promise<T>
  publishStatus: (sessionId: string) => void
  wakeQueuedMessages: (sessionId: string) => void
}

export type HostResurrection = StructuredAgentSessionResurrection

export function start(
  host: HostResurrectionCollaborators,
  attachContext: () => StructuredAgentSessionAttachContext,
  wakeQueuedMessages: (sessionId: string) => void
): HostResurrection | undefined {
  const surface: HostResurrectionSurface = {
    deps: host.deps,
    now: host.now,
    conversation: (sessionId) => host.lifetime.conversation(sessionId),
    attachContext,
    serialize: host.serialize,
    publishStatus: (sessionId) => host.clientDelivery.publishStatus(sessionId),
    wakeQueuedMessages
  }
  const setting = surface.deps.chatResurrection
  if (!setting) {
    return undefined
  }
  const { store, logger } = surface.deps
  const resurrection = new StructuredAgentSessionResurrection({
    enabled: setting.enabled,
    open: (sessionId) => store.isSessionTabVisible(sessionId),
    tryOnce: (sessionId) => resurrectOnce(surface, sessionId),
    publish: surface.publishStatus,
    now: surface.now,
    onTryFailed: (sessionId, error) =>
      logger.warn('bringing a chat back failed', { scope: 'chat-resurrection', sessionId, error })
  })
  setting.observe = (sessionId, observed) => resurrection.observe(sessionId, observed)
  const unsubscribe = setting.subscribe?.(() => resurrection.settingChanged())
  // Chats that went down before this host started are found by opening them: their projection says so.
  const checked = new Map<string, number>()
  const sweep = async (): Promise<void> => {
    for (const sessionId of store.listVisibleSessionIds()) {
      const turn = store.getConversation(sessionId)?.lastTurn
      if (
        !turn ||
        (turn.outcome !== 'failure' && turn.outcome !== 'interruption') ||
        checked.get(sessionId) === turn.at ||
        resurrection.tracked(sessionId)
      ) {
        continue
      }
      checked.set(sessionId, turn.at)
      try {
        await surface.conversation(sessionId)
        surface.publishStatus(sessionId)
      } catch (error) {
        logger.warn('checking a chat for a stopped agent failed', {
          scope: 'chat-resurrection',
          sessionId,
          error
        })
      }
    }
  }
  let timer: NodeJS.Timeout | undefined
  const every = (ms: number): void => {
    timer = setTimeout(() => {
      void sweep().finally(() => every(SWEEP_EVERY_MS))
    }, ms)
    timer.unref?.()
  }
  every(SWEEP_FIRST_MS)
  const dispose = resurrection.dispose.bind(resurrection)
  return Object.assign(resurrection, {
    dispose: () => {
      clearTimeout(timer)
      unsubscribe?.()
      setting.observe = undefined
      dispose()
    }
  })
}

/** Resume the chat's own session; then send what its failed start left waiting, in order. */
async function resurrectOnce(
  surface: HostResurrectionSurface,
  sessionId: string
): Promise<StructuredAgentSessionResurrectionTry> {
  const session = await surface.conversation(sessionId)
  // Joins a start already in flight and answers ok beside a live child: never a second agent.
  const outcome = await startStructuredAgentSessionAgentForOperation(
    surface.attachContext(),
    sessionId
  )
  if (!outcome.ok) {
    const { refusal } = outcome
    const final =
      !START_REFUSAL_RESUMABLE[refusal.code] ||
      (refusal.details !== undefined &&
        'reason' in refusal.details &&
        refusal.details.reason === 'claimConflicted')
    return final ? { ok: false, final: true } : { ok: false }
  }
  await surface.serialize(sessionId, async () => {
    const pauses = await session.journal.queuedMessages.pauses()
    // A person's Stop or Clear still holds the queue; only a failed start or a restart is lifted.
    if (pauses.some((pause) => pause.reason !== 'failed' && pause.reason !== 'restarted')) {
      return
    }
    if (
      await resumeStructuredQueue(
        session.journal,
        structuredAgentSessionConversationFence(surface.deps.store, sessionId)
      )
    ) {
      surface.wakeQueuedMessages(sessionId)
    }
  })
  return { ok: true }
}
