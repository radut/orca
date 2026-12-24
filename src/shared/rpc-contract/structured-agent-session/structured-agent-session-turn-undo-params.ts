import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import {
  AGENT_SESSION_TURN_UNDO_MAX_FILES,
  AgentSessionTurnUndoFileSchema
} from '../../agent-session/lifecycle/turn-undo/agent-session-turn-undo'
import { Identifier, SessionId } from './structured-agent-session-identifiers'

export const TurnUndoParams = lazyZodSchema(() =>
  z
    .object({
      sessionId: SessionId,
      itemId: Identifier('Invalid item id', 4096),
      mode: z.enum(['undo', 'redo']),
      files: z.array(AgentSessionTurnUndoFileSchema).min(1).max(AGENT_SESSION_TURN_UNDO_MAX_FILES),
      apply: z.boolean()
    })
    .strict()
)
