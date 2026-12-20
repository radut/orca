import { diffArrays } from 'diff'
import type {
  AgentSessionTurnUndoFileAction,
  AgentSessionTurnUndoSkipReason
} from '../../../../shared/agent-session/lifecycle/turn-undo/agent-session-turn-undo'

export const TURN_UNDO_MAX_FILE_BYTES = 1024 * 1024
const BINARY_PROBE_BYTES = 8000
const MAX_EDIT_LENGTH = 20_000

/** One path's content as the checkpoint holds it or as disk has it now. */
export type TurnUndoSide =
  | { kind: 'file'; bytes: Buffer; executable: boolean }
  | { kind: 'missing' }
  /** Over the size Undo reads, so never compared. */
  | { kind: 'large' }
  /** A symlink, directory, submodule or anything else Undo never writes over. */
  | { kind: 'other' }

export type TurnUndoPlan =
  | {
      kind: 'write'
      action: Exclude<AgentSessionTurnUndoFileAction, 'remove'>
      bytes: Buffer
      executable: boolean
      added: number
      removed: number
    }
  | { kind: 'delete'; action: 'remove'; added: 0; removed: number }
  | { kind: 'skip'; reason: AgentSessionTurnUndoSkipReason }

type Hunk = { start: number; end: number; lines: string[] }

// Latin-1 maps each byte to one code unit, so lines split and rejoin byte for byte.
const linesOf = (bytes: Buffer): string[] => bytes.toString('latin1').split(/(?<=\n)/)
const lineCount = (bytes: Buffer): number => (bytes.length === 0 ? 0 : linesOf(bytes).length)

function hunks(base: string[], other: string[]): Hunk[] | null {
  const changes = diffArrays(base, other, { maxEditLength: MAX_EDIT_LENGTH })
  if (!changes) {
    return null
  }
  const out: Hunk[] = []
  let position = 0
  let open: Hunk | null = null
  for (const change of changes) {
    if (!change.added && !change.removed) {
      if (open) {
        out.push(open)
        open = null
      }
      position += change.count
      continue
    }
    open ??= { start: position, end: position, lines: [] }
    if (change.removed) {
      open.end += change.count
      position += change.count
    } else {
      open.lines.push(...change.value)
    }
  }
  if (open) {
    out.push(open)
  }
  return out
}

/** Apply base→theirs onto ours; null when a hunk of theirs touches or borders one of ours. */
export function mergeTurnUndoText(base: Buffer, ours: Buffer, theirs: Buffer): Buffer | null {
  const baseLines = linesOf(base)
  const undo = hunks(baseLines, linesOf(theirs))
  const later = hunks(baseLines, linesOf(ours))
  if (!undo || !later) {
    return null
  }
  // Closed intervals: an edit next to a later edit counts as overlapping, never merged blind.
  if (undo.some((u) => later.some((l) => u.start <= l.end && l.start <= u.end))) {
    return null
  }
  const all = [...undo, ...later].sort((a, b) => a.start - b.start)
  const out: string[] = []
  let position = 0
  for (const hunk of all) {
    out.push(...baseLines.slice(position, hunk.start), ...hunk.lines)
    position = hunk.end
  }
  out.push(...baseLines.slice(position))
  return Buffer.from(out.join(''), 'latin1')
}

const sameSide = (a: TurnUndoSide, b: TurnUndoSide): boolean =>
  a.kind === b.kind &&
  (a.kind !== 'file' ||
    (b.kind === 'file' && a.executable === b.executable && a.bytes.equals(b.bytes)))

const isBinary = (side: TurnUndoSide): boolean =>
  side.kind === 'file' && side.bytes.subarray(0, BINARY_PROBE_BYTES).includes(0)

const isTooLarge = (side: TurnUndoSide): boolean =>
  side.kind === 'large' || (side.kind === 'file' && side.bytes.length > TURN_UNDO_MAX_FILE_BYTES)

function changedLines(from: Buffer, to: Buffer): { added: number; removed: number } {
  const changes = diffArrays(linesOf(from), linesOf(to), { maxEditLength: MAX_EDIT_LENGTH })
  if (!changes) {
    return { added: lineCount(to), removed: lineCount(from) }
  }
  let added = 0
  let removed = 0
  for (const change of changes) {
    if (change.added) {
      added += change.count
    } else if (change.removed) {
      removed += change.count
    }
  }
  return { added, removed }
}

/** What undoing before→after does to `current`, refusing anything changed again where the turn changed it. */
export function planTurnUndo(
  before: TurnUndoSide,
  after: TurnUndoSide,
  current: TurnUndoSide
): TurnUndoPlan {
  const sides = [before, after, current]
  if (sides.some((side) => side.kind === 'other')) {
    return { kind: 'skip', reason: 'not-a-file' }
  }
  if (sides.some(isTooLarge)) {
    return { kind: 'skip', reason: 'too-large' }
  }
  if (sameSide(before, after)) {
    return { kind: 'skip', reason: 'not-recorded' }
  }
  if (sameSide(current, before)) {
    return { kind: 'skip', reason: 'already-undone' }
  }
  if (sides.some(isBinary)) {
    return { kind: 'skip', reason: 'binary' }
  }
  if (current.kind !== 'file') {
    // Gone since the turn, or the turn deleted it and it is still gone with nothing to compare.
    return before.kind === 'file' && after.kind === 'missing'
      ? {
          kind: 'write',
          action: 'restore',
          bytes: before.bytes,
          executable: before.executable,
          ...changedLines(Buffer.alloc(0), before.bytes)
        }
      : { kind: 'skip', reason: 'changed-since' }
  }
  if (sameSide(current, after)) {
    return before.kind === 'file'
      ? {
          kind: 'write',
          action: 'restore',
          bytes: before.bytes,
          executable: before.executable,
          ...changedLines(current.bytes, before.bytes)
        }
      : { kind: 'delete', action: 'remove', added: 0, removed: lineCount(current.bytes) }
  }
  if (after.kind !== 'file') {
    return { kind: 'skip', reason: 'exists-again' }
  }
  if (before.kind !== 'file') {
    return { kind: 'skip', reason: 'changed-since' }
  }
  const merged = mergeTurnUndoText(after.bytes, current.bytes, before.bytes)
  if (!merged) {
    return { kind: 'skip', reason: 'changed-since' }
  }
  // A mode the turn changed goes back; a mode changed since stays.
  const executable =
    before.executable !== after.executable && current.executable === after.executable
      ? before.executable
      : current.executable
  return {
    kind: 'write',
    action: 'merge',
    bytes: merged,
    executable,
    ...changedLines(current.bytes, merged)
  }
}
