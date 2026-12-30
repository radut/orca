// `agentSession.turnUndo` — preview or put back one finished turn's recorded file changes, or redo
// that, on the chat's host. The conversation stays as it is.

import { defineMethod } from '../../../core'
import { TurnUndoParams } from '../../../../../../shared/rpc-contract/structured-agent-session/structured-agent-session-turn-undo-params'
import {
  ensureStructuredHostInstalled,
  requireStructuredCapability,
  requireStructuredSessionHost
} from '../creation/structured-agent-session-gate'

export const STRUCTURED_AGENT_SESSION_TURN_UNDO_METHODS = [
  defineMethod({
    name: 'agentSession.turnUndo',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: { class: 'scoped', hostWindow: 'none', member: false } },
    params: TurnUndoParams,
    handler: async (params, ctx) => {
      requireStructuredCapability(ctx)
      await ensureStructuredHostInstalled(ctx)
      return requireStructuredSessionHost(ctx, params.sessionId).turnUndo(params)
    }
  })
]
