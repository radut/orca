import type { StructuredAgentSessionTurnCompletionSubscriber } from '../../agent-session-wire/observations/structured-agent-session-turn-completion-subscribers'
import { turnUndoAfterKey, turnUndoScope } from './turn-undo-keys'

type Pending = {
  itemId: string
  cwd: string
  wslDistro: string | null
  workspaceId?: string
  /** When the baseline was taken; an end committed before it belongs to an earlier turn. */
  since: number
  /** Another chat in the workspace ran meanwhile, so the turn's end holds its edits too. */
  tainted: boolean
}

export type TurnUndoAfterCaptureDeps = {
  capture: (input: {
    sessionId: string
    itemId: string
    cwd: string
    wslDistro: string | null
    workspaceId?: string
    signal: AbortSignal
  }) => Promise<void>
  sessionWorking: (sessionId: string) => Promise<boolean>
  workspaceBusy: (cwd: string, wslDistro: string | null, sessionId: string) => Promise<boolean>
  workspaceOf: (sessionId: string) => string | undefined
}

/** Capture the workspace as each turn leaves it, bound to the item whose baseline opened it. A
 *  turn that a later send, another chat or a restart overtakes gets none, and Undo stays off. */
export function createTurnUndoAfterCapture(deps: TurnUndoAfterCaptureDeps) {
  const pending = new Map<string, Pending>()
  const running = new Map<string, AbortController>()

  const captureEnd = async (sessionId: string, signal: AbortSignal): Promise<void> => {
    const turn = pending.get(sessionId)
    if (!turn || turn.tainted) {
      pending.delete(sessionId)
      return
    }
    pending.delete(sessionId)
    // Still working (queued send, workers, a skipped-baseline turn): this end can't be told apart from later work.
    if ((await deps.sessionWorking(sessionId)) || signal.aborted) {
      return
    }
    if ((await deps.workspaceBusy(turn.cwd, turn.wslDistro, sessionId)) || signal.aborted) {
      return
    }
    await deps.capture({
      sessionId: turnUndoScope(sessionId),
      itemId: turnUndoAfterKey(turn.itemId),
      cwd: turn.cwd,
      wslDistro: turn.wslDistro,
      ...(turn.workspaceId !== undefined ? { workspaceId: turn.workspaceId } : {}),
      signal
    })
  }

  const start = (sessionId: string): void => {
    running.get(sessionId)?.abort()
    const controller = new AbortController()
    running.set(sessionId, controller)
    void captureEnd(sessionId, controller.signal)
      .catch(() => undefined)
      .finally(() => {
        if (running.get(sessionId) === controller) {
          running.delete(sessionId)
        }
      })
  }

  return {
    /** Before a new baseline: drop an end nobody captured and stop one in flight, so a send
     *  never waits on it (an aborted capture leaves no ready row, so Undo stays off). */
    beforeBaseline: (sessionId: string): void => {
      pending.delete(sessionId)
      running.get(sessionId)?.abort()
      running.delete(sessionId)
    },
    afterBaseline: (sessionId: string, turn: Omit<Pending, 'tainted' | 'since'>): void => {
      pending.set(sessionId, { ...turn, since: Date.now(), tainted: false })
    },
    forget: (sessionId: string): void => {
      pending.delete(sessionId)
    },
    subscriber: {
      id: 'turn-undo-after-capture',
      onObserved: (sessionId: string, isRunning: boolean) => {
        if (!isRunning || pending.size === 0) {
          return
        }
        const workspaceId = deps.workspaceOf(sessionId)
        for (const [otherId, turn] of pending) {
          if (
            otherId !== sessionId &&
            workspaceId !== undefined &&
            turn.workspaceId === workspaceId
          ) {
            turn.tainted = true
          }
        }
      },
      emit: (event) => {
        if (event.type === 'completion' && !event.completion.awaitingUser) {
          const { sessionId, completedAt } = event.completion
          const turn = pending.get(sessionId)
          if (turn && completedAt >= turn.since) {
            start(sessionId)
          }
        }
      }
    } satisfies StructuredAgentSessionTurnCompletionSubscriber
  }
}
