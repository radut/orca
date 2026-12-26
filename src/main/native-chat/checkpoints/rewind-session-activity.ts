import type {
  StructuredAgentSessionHostDeps,
  StructuredAgentSessionHostSession
} from '../agent-session-wire/host/structured-agent-session-host-types'
import { hostStructuredAgentSessionCurrentWork } from '../agent-session-wire/observations/structured-agent-session-host-current-work'

export type RewindCheckpointHostView = {
  deps: StructuredAgentSessionHostDeps
  sessions: ReadonlyMap<string, StructuredAgentSessionHostSession>
  conversationDelivery?: { loop: { isRunning: (id: string) => boolean } }
  runtimeState: {
    hasDeliveryWork: (id: string) => boolean
    startFlights?: { has: (id: string) => boolean; startingSessionIds: () => string[] }
  }
  clientDelivery: { childWorkOpen: (id: string) => boolean }
  now: () => number
}

/** A chat starting, delivering, with child work open or mid-turn: its files may still change. */
export async function rewindSessionActive(
  host: RewindCheckpointHostView,
  sessionId: string,
  signal?: AbortSignal
): Promise<boolean> {
  const { deps, sessions, conversationDelivery, runtimeState, clientDelivery } = host
  return (
    (runtimeState.startFlights?.has(sessionId) ?? false) ||
    (conversationDelivery?.loop.isRunning(sessionId) ?? false) ||
    runtimeState.hasDeliveryWork(sessionId) ||
    clientDelivery.childWorkOpen(sessionId) ||
    (
      await hostStructuredAgentSessionCurrentWork(
        { store: deps.store, sessions },
        sessionId,
        signal
      ).catch(() => null)
    )?.working() === true
  )
}
