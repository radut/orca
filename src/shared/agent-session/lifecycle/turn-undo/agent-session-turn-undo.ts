import * as z from 'zod'
import { lazyZodSchema } from '../../../schema/lazy-zod-schema'

// Undo one finished turn's recorded file changes on disk, leaving the conversation as it is.

export const AGENT_SESSION_TURN_UNDO_MAX_FILES = 200

/** Agents whose edits the chat records and whose next prompt carries Orca's note to them. */
export const AGENT_SESSION_TURN_UNDO_AGENTS: ReadonlySet<string> = new Set(['claude', 'codex'])

export type AgentSessionTurnUndoMode = 'undo' | 'redo'

/** A file the turn's edit tools reported; `oldPath` when they renamed it. `created`/`deleted`:
 *  the tools reported creating it first or deleting it last, the only proof Undo or Redo
 *  accepts for removing a file a checkpoint lacks (it may have been ignored). */
export type AgentSessionTurnUndoFile = {
  path: string
  oldPath?: string
  created?: true
  deleted?: true
}

export type AgentSessionTurnUndoParams = {
  sessionId: string
  /** The turn's opening user item, as Rewind names it. */
  itemId: string
  mode: AgentSessionTurnUndoMode
  files: AgentSessionTurnUndoFile[]
  /** False previews: nothing on disk changes. */
  apply: boolean
}

export type AgentSessionTurnUndoFileAction = 'restore' | 'remove' | 'merge'

export type AgentSessionTurnUndoSkipReason =
  | 'changed-since'
  | 'exists-again'
  | 'binary'
  | 'too-large'
  | 'not-a-file'
  | 'outside-workspace'
  | 'not-recorded'
  | 'already-undone'
  | 'converted'
  | 'case-only-rename'
  /** Not proven new: no tool record of creating it, ignore rules changed, or a nested repository. */
  | 'maybe-existed'
  | 'write-failed'

export type AgentSessionTurnUndoFileVerdict = {
  path: string
} & (
  | { action: AgentSessionTurnUndoFileAction; added: number; removed: number }
  | { skipped: AgentSessionTurnUndoSkipReason }
)

export type AgentSessionTurnUndoUnavailableReason =
  | 'no-checkpoint'
  | 'workspace-busy'
  | 'unsupported-agent'
  | 'unsupported-location'
  | 'git-index-locked'
  | 'failed'

export type AgentSessionTurnUndoResult =
  | { ok: true; files: AgentSessionTurnUndoFileVerdict[]; applied: boolean; redoable: boolean }
  | { ok: false; reason: AgentSessionTurnUndoUnavailableReason }

const Path = lazyZodSchema(() => z.string().min(1).max(4096))
export const AgentSessionTurnUndoFileSchema = lazyZodSchema(() =>
  z
    .object({
      path: Path,
      oldPath: Path.optional(),
      created: z.literal(true).optional(),
      deleted: z.literal(true).optional()
    })
    .strict()
)
