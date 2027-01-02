// Undo's own checkpoints sit apart from Rewind's rows, so Rewind's caps and lookups never see them.

export const turnUndoScope = (sessionId: string): string => `${sessionId}#turn-undo`

/** The workspace as the turn that `baselineItemId` opened left it. */
export const turnUndoAfterKey = (baselineItemId: string): string => `after:${baselineItemId}`

/** The workspace just before and just after the last Undo of that turn, which Redo swaps back. */
export const turnUndoRedoKeys = (baselineItemId: string) => ({
  before: `undo-before:${baselineItemId}`,
  after: `undo-after:${baselineItemId}`
})

export const turnUndoScopedItemIds = (itemIds: readonly string[]): string[] =>
  itemIds.flatMap((itemId) => {
    const redo = turnUndoRedoKeys(itemId)
    return [turnUndoAfterKey(itemId), redo.before, redo.after]
  })

export { AGENT_SESSION_TURN_UNDO_AGENTS as TURN_UNDO_PROVIDERS } from '../../../../shared/agent-session/lifecycle/turn-undo/agent-session-turn-undo'
