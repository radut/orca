import { gitExecFileAsyncBuffer } from '../../../git/command-runner/git-exec-file-buffer'
import {
  buildCheckpointEnv,
  runCheckpointGit,
  type CheckpointGitTarget
} from '../git/git-checkpoint-env'
import { TURN_UNDO_MAX_FILE_BYTES, type TurnUndoSide } from './turn-undo-plan'

type TreeEntry = { mode: string; oid: string; size: number | null }

// Attributes that run a program or re-encode bytes, so a checkpoint blob and disk can't be compared.
const CONVERTING_ATTRIBUTES = ['filter', 'working-tree-encoding', 'ident'] as const

export async function readTurnUndoPrefix(target: CheckpointGitTarget): Promise<string> {
  return (await runCheckpointGit(target, ['rev-parse', '--show-prefix'])).stdout.trim()
}

/** The entries `commit` holds at `topPaths` (paths from the repository top). */
export async function readTurnUndoTree(
  target: CheckpointGitTarget,
  commit: string,
  topPaths: readonly string[]
): Promise<Map<string, TreeEntry>> {
  const entries = new Map<string, TreeEntry>()
  if (topPaths.length === 0) {
    return entries
  }
  const { stdout } = await runCheckpointGit(target, [
    '--literal-pathspecs',
    'ls-tree',
    '-z',
    '-l',
    '--full-tree',
    commit,
    '--',
    ...topPaths
  ])
  for (const record of stdout.split('\0')) {
    const tab = record.indexOf('\t')
    if (tab === -1) {
      continue
    }
    const [mode = '', , oid = '', size = ''] = record.slice(0, tab).split(/\s+/)
    const bytes = Number(size)
    entries.set(record.slice(tab + 1), {
      mode,
      oid,
      size: Number.isFinite(bytes) ? bytes : null
    })
  }
  return entries
}

/** Paths (from cwd) whose attributes convert them through a filter, encoding or ident. */
export async function readTurnUndoConvertedPaths(
  target: CheckpointGitTarget,
  cwdPaths: readonly string[]
): Promise<Set<string>> {
  const converted = new Set<string>()
  if (cwdPaths.length === 0) {
    return converted
  }
  const { stdout } = await runCheckpointGit(target, [
    'check-attr',
    '-z',
    ...CONVERTING_ATTRIBUTES,
    '--',
    ...cwdPaths
  ])
  const fields = stdout.split('\0')
  for (let index = 0; index + 2 < fields.length; index += 3) {
    const value = fields[index + 2]
    if (value !== 'unspecified' && value !== 'unset') {
      converted.add(fields[index] ?? '')
    }
  }
  return converted
}

/** A tree entry as checkout would write it, with Rewind's restore settings. */
export async function readTurnUndoTreeSide(
  target: CheckpointGitTarget,
  topPath: string,
  entry: TreeEntry | undefined
): Promise<TurnUndoSide> {
  if (!entry) {
    return { kind: 'missing' }
  }
  if (entry.mode !== '100644' && entry.mode !== '100755') {
    return { kind: 'other' }
  }
  if (entry.size === null || entry.size > TURN_UNDO_MAX_FILE_BYTES) {
    return { kind: 'large' }
  }
  const { stdout } = await gitExecFileAsyncBuffer(
    ['-c', 'core.autocrlf=false', 'cat-file', '--filters', `--path=${topPath}`, entry.oid],
    {
      cwd: target.cwd,
      env: buildCheckpointEnv(),
      maxBuffer: TURN_UNDO_MAX_FILE_BYTES * 3,
      ...(target.timeoutMs !== undefined ? { timeout: target.timeoutMs } : {}),
      ...(target.signal ? { signal: target.signal } : {})
    }
  )
  return { kind: 'file', bytes: stdout, executable: entry.mode === '100755' }
}
