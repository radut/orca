import path from 'node:path'
import type {
  AgentSessionTurnUndoFile,
  AgentSessionTurnUndoFileVerdict,
  AgentSessionTurnUndoMode,
  AgentSessionTurnUndoSkipReason
} from '../../../../shared/agent-session/lifecycle/turn-undo/agent-session-turn-undo'
import type { CheckpointGitTarget } from '../git/git-checkpoint-env'
import { isTurnUndoPathContained, readTurnUndoDiskSide, writeTurnUndoFile } from './turn-undo-disk'
import {
  readTurnUndoConvertedPaths,
  readTurnUndoPrefix,
  readTurnUndoTree,
  readTurnUndoTreeSide
} from './turn-undo-git'
import { turnUndoIgnoreRulesChanged, turnUndoInNestedRepository } from './turn-undo-removal-proof'
import { planTurnUndo, type TurnUndoPlan, type TurnUndoSide } from './turn-undo-plan'

type Entry = {
  shown: string
  top: string
  fromCwd: string
  absolute: string
  /** The recorded edits show this run may remove the path: the turn created it (Undo), or
   *  deleted it, or renamed it away (Redo). */
  removable: boolean
}
type Classified = Entry & { current: TurnUndoSide; plan: TurnUndoPlan }
/** A file, or a rename's two paths, which go back together or not at all. */
export type TurnUndoUnit = Classified[]

// Skips that leave nothing behind for the other half of a rename to clash with.
const HARMLESS = new Set<AgentSessionTurnUndoSkipReason>(['not-recorded', 'already-undone'])

// Mac and Windows disks usually ignore letter case; Linux ones don't.
const fold = (value: string): string =>
  process.platform === 'linux' ? value : value.normalize('NFC').toLowerCase()

function resolveEntry(
  cwd: string,
  prefix: string,
  shown: string,
  removable: boolean
): Entry | null {
  const absolute = path.resolve(cwd, shown)
  const fromCwd = path.relative(cwd, absolute)
  if (fromCwd === '' || fromCwd.startsWith('..') || path.isAbsolute(fromCwd)) {
    return null
  }
  const slashed = fromCwd.split(path.sep).join('/')
  return { shown, top: `${prefix}${slashed}`, fromCwd: slashed, absolute, removable }
}

const skip = (reason: AgentSessionTurnUndoSkipReason): TurnUndoPlan => ({ kind: 'skip', reason })

/** Plan every recorded file between two checkpoints against disk now; reads only. */
export async function classifyTurnUndo(input: {
  target: CheckpointGitTarget
  beforeCommit: string
  afterCommit: string
  /** When the earlier checkpoint was taken, to tell whether ignore rules changed since. */
  beforeCapturedAt: number
  mode: AgentSessionTurnUndoMode
  files: readonly AgentSessionTurnUndoFile[]
}): Promise<{ units: TurnUndoUnit[]; outside: string[] }> {
  const { target } = input
  const prefix = await readTurnUndoPrefix(target)
  const seen = new Set<string>()
  const outside: string[] = []
  const grouped: Entry[][] = []
  for (const file of input.files) {
    const unit: Entry[] = []
    const paths = file.oldPath
      ? [
          { shown: file.oldPath, removable: input.mode === 'redo' },
          { shown: file.path, removable: input.mode === 'undo' }
        ]
      : [
          {
            shown: file.path,
            removable: input.mode === 'undo' ? file.created === true : file.deleted === true
          }
        ]
    for (const { shown, removable } of paths) {
      const entry = resolveEntry(target.cwd, prefix, shown, removable)
      if (!entry) {
        outside.push(shown)
      } else if (!seen.has(entry.top)) {
        seen.add(entry.top)
        unit.push(entry)
      }
    }
    if (unit.length > 0) {
      grouped.push(unit)
    }
  }
  const entries = grouped.flat()
  const tops = entries.map((entry) => entry.top)
  const [beforeTree, afterTree, converted] = await Promise.all([
    readTurnUndoTree(target, input.beforeCommit, tops),
    readTurnUndoTree(target, input.afterCommit, tops),
    readTurnUndoConvertedPaths(
      target,
      entries.map((entry) => entry.fromCwd)
    )
  ])
  const classifyEntry = async (entry: Entry, caseClash: boolean): Promise<Classified> => {
    const missing: TurnUndoSide = { kind: 'missing' }
    if (caseClash) {
      return { ...entry, current: missing, plan: skip('case-only-rename') }
    }
    if (!(await isTurnUndoPathContained(target.cwd, entry.absolute))) {
      return { ...entry, current: missing, plan: skip('outside-workspace') }
    }
    if (converted.has(entry.fromCwd)) {
      return { ...entry, current: missing, plan: skip('converted') }
    }
    try {
      const before = await readTurnUndoTreeSide(target, entry.top, beforeTree.get(entry.top))
      const after = await readTurnUndoTreeSide(target, entry.top, afterTree.get(entry.top))
      const hint =
        after.kind === 'file' ? after.executable : before.kind === 'file' && before.executable
      const current = await readTurnUndoDiskSide(entry.absolute, hint)
      return { ...entry, current, plan: planTurnUndo(before, after, current) }
    } catch {
      return { ...entry, current: missing, plan: skip('write-failed') }
    }
  }
  let rulesChanged: Promise<boolean> | null = null
  // A file absent from the earlier checkpoint may only have been ignored there: remove it only
  // when the agent's own records say so, Git's ignore rules held still and no nested
  // repository hides it.
  const proveCreated = async (entry: Classified): Promise<Classified> => {
    if (entry.plan.kind !== 'delete') {
      return entry
    }
    if (!entry.removable) {
      return { ...entry, plan: skip('maybe-existed') }
    }
    rulesChanged ??= turnUndoIgnoreRulesChanged(input).catch(() => true)
    const unproven =
      (await rulesChanged) ||
      (await turnUndoInNestedRepository({
        target,
        beforeCommit: input.beforeCommit,
        prefix,
        fromCwd: entry.fromCwd
      }).catch(() => true))
    return unproven ? { ...entry, plan: skip('maybe-existed') } : entry
  }
  const units: TurnUndoUnit[] = []
  for (const unit of grouped) {
    // A case-only rename on a case-insensitive disk is one file under two names.
    const caseClash =
      unit.length > 1 && new Set(unit.map((entry) => fold(entry.top))).size < unit.length
    const classified = await Promise.all(
      unit.map(async (entry) => proveCreated(await classifyEntry(entry, caseClash)))
    )
    const blocking = classified.find(
      (entry) => entry.plan.kind === 'skip' && !HARMLESS.has(entry.plan.reason)
    )?.plan
    units.push(
      blocking && classified.length > 1
        ? classified.map((entry) =>
            entry.plan.kind === 'skip' ? entry : { ...entry, plan: blocking }
          )
        : classified
    )
  }
  return { units, outside }
}

export function turnUndoVerdict(entry: Classified): AgentSessionTurnUndoFileVerdict {
  return entry.plan.kind === 'skip'
    ? { path: entry.shown, skipped: entry.plan.reason }
    : {
        path: entry.shown,
        action: entry.plan.action,
        added: entry.plan.added,
        removed: entry.plan.removed
      }
}

/** Write each planned file, judging each against disk again right before it changes. */
export async function applyTurnUndo(
  units: readonly TurnUndoUnit[]
): Promise<AgentSessionTurnUndoFileVerdict[]> {
  const verdicts: AgentSessionTurnUndoFileVerdict[] = []
  for (const unit of units) {
    // Bring a rename's old path back before removing its new one, so a failure leaves two copies, never none.
    const ordered = [...unit].sort(
      (a, b) => Number(a.plan.kind === 'delete') - Number(b.plan.kind === 'delete')
    )
    let blocked: AgentSessionTurnUndoSkipReason | null = null
    for (const entry of ordered) {
      const { plan } = entry
      if (plan.kind === 'skip' || blocked) {
        verdicts.push(
          blocked && plan.kind !== 'skip'
            ? { path: entry.shown, skipped: blocked }
            : turnUndoVerdict(entry)
        )
        continue
      }
      try {
        const next =
          plan.kind === 'delete' ? null : { bytes: plan.bytes, executable: plan.executable }
        if (await writeTurnUndoFile(entry.absolute, entry.current, next)) {
          verdicts.push(turnUndoVerdict(entry))
          continue
        }
        blocked = 'changed-since'
      } catch {
        blocked = 'write-failed'
      }
      verdicts.push({ path: entry.shown, skipped: blocked })
    }
  }
  return verdicts
}
