import { createContext, useMemo } from 'react'
import type { RuntimeClientTarget } from '../../../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { AGENT_SESSION_TURN_UNDO_AGENTS } from '../../../../../../../shared/agent-session/lifecycle/turn-undo/agent-session-turn-undo'
import { AGENT_SESSION_TURN_UNDO_RUNTIME_CAPABILITY } from '../../../../../../../shared/agent-session/capabilities/agent-session-runtime-capabilities'
import { useStructuredAgentSessionHostCapability } from '@/runtime/native-chat/host-capabilities/structured-agent-session-host-capability'

export type NativeChatTurnUndoSurface = {
  target: RuntimeClientTarget
  sessionId: string
  /** While the chat works, its turns' files are still moving: no Undo. */
  working: boolean
}

/** Undo of a finished turn's file changes; absent where the agent or its host can't. */
export const NativeChatTurnUndoContext = createContext<NativeChatTurnUndoSurface | undefined>(
  undefined
)

export function useNativeChatTurnUndoSurface(
  target: RuntimeClientTarget,
  sessionId: string,
  agent: string,
  working: boolean
): NativeChatTurnUndoSurface | undefined {
  // An older host has no after-turn checkpoints to undo from.
  const supported = useStructuredAgentSessionHostCapability(
    target,
    AGENT_SESSION_TURN_UNDO_RUNTIME_CAPABILITY,
    true
  )
  const offered = supported && AGENT_SESSION_TURN_UNDO_AGENTS.has(agent)
  return useMemo(
    () => (offered ? { target, sessionId, working } : undefined),
    [offered, sessionId, target, working]
  )
}
