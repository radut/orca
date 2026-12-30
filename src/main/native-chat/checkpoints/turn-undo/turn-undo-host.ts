import type {
  AgentSessionTurnUndoParams,
  AgentSessionTurnUndoResult
} from '../../../../shared/agent-session/lifecycle/turn-undo/agent-session-turn-undo'
import { setOrcaAgentNote } from '../../mcp-apps/mcp-app-model-context'
import type { RewindCheckpointWorkspaceBusyCheck } from '../rewind-checkpoint-budget'
import { checkpointWslDistro } from '../git/git-checkpoint-env'
import type { RewindCheckpointService } from '../rewind-checkpoint-service'
import { createTurnUndoAfterCapture } from './turn-undo-after-capture'
import { TURN_UNDO_PROVIDERS, turnUndoScope, turnUndoScopedItemIds } from './turn-undo-keys'
import { runTurnUndo } from './turn-undo-run'

/** Undo of a turn's files beside Rewind: the after-turn captures and the Undo call itself. */
export function createTurnUndoHost(input: {
  getService: () => RewindCheckpointService
  providerOf: (sessionId: string) => string | undefined
  workspaceOf: (sessionId: string) => string | undefined
  sessionActive: (sessionId: string) => Promise<boolean>
  isWorkspaceBusy: RewindCheckpointWorkspaceBusyCheck
}) {
  const busy = async (cwd: string, wslDistro: string | null, sessionId: string) =>
    (await input.sessionActive(sessionId)) || input.isWorkspaceBusy(cwd, wslDistro, sessionId)
  const afterCapture = createTurnUndoAfterCapture({
    capture: (turn) => input.getService().captureTurnBaseline(turn),
    sessionWorking: input.sessionActive,
    workspaceBusy: input.isWorkspaceBusy,
    workspaceOf: input.workspaceOf
  })
  return {
    turnCompletionSubscriber: afterCapture.subscriber,
    beforeBaseline: afterCapture.beforeBaseline,
    afterBaseline: (
      sessionId: string,
      turn: { itemId: string; cwd: string; wslDistro: string | null; workspaceId?: string }
    ): void => {
      // Undo refuses WSL files, so their turns need no after-turn capture.
      if (
        TURN_UNDO_PROVIDERS.has(input.providerOf(sessionId) ?? '') &&
        !checkpointWslDistro(turn.cwd, turn.wslDistro)
      ) {
        afterCapture.afterBaseline(sessionId, turn)
      }
    },
    turnUndo: (params: AgentSessionTurnUndoParams): Promise<AgentSessionTurnUndoResult> =>
      runTurnUndo(
        {
          ...input.getService().turnUndoAccess(),
          providerOf: input.providerOf,
          workspaceBusy: busy,
          setAgentNote: (sessionId, text) => setOrcaAgentNote(sessionId, 'turn-undo', text)
        },
        params
      ),
    pruneAfterRewind: (sessionId: string, removedItemIds: readonly string[]) =>
      input
        .getService()
        .pruneAfterRewind(turnUndoScope(sessionId), turnUndoScopedItemIds(removedItemIds)),
    deleteSessionCheckpoints: (sessionId: string) => {
      afterCapture.forget(sessionId)
      return input.getService().deleteSessionCheckpoints(turnUndoScope(sessionId))
    }
  }
}
