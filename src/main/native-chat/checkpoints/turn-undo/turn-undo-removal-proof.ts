import { lstat, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'
import { runCheckpointGit, type CheckpointGitTarget } from '../git/git-checkpoint-env'
import { readTurnUndoTree } from './turn-undo-git'

// Coarse file-system clocks may stamp a write slightly before the capture that preceded it.
const MTIME_SLACK_MS = 2_000

async function changedSince(file: string, since: number): Promise<boolean> {
  try {
    return (await stat(file)).mtimeMs >= since - MTIME_SLACK_MS
  } catch {
    return false
  }
}

/** Ignore rules outside the checkpoints: config, info/exclude and the excludes file. A file
 *  deleted during the turn shows on its folder's mtime. */
async function excludeFilesChangedSince(target: CheckpointGitTarget, since: number) {
  const gitPath = async (name: string) =>
    path.resolve(
      target.cwd,
      (await runCheckpointGit(target, ['rev-parse', '--git-path', name])).stdout.trim()
    )
  const configured = (
    await runCheckpointGit(target, ['config', '--path', '--get', 'core.excludesFile'], {
      allowNonZeroExit: true
    })
  ).stdout.trim()
  const xdg = process.env.XDG_CONFIG_HOME || path.join(homedir(), '.config')
  const excludes = [await gitPath('info/exclude'), configured || path.join(xdg, 'git', 'ignore')]
  const files = [
    ...excludes,
    ...excludes.map((file) => path.dirname(file)),
    await gitPath('config'),
    path.join(homedir(), '.gitconfig'),
    path.join(xdg, 'git', 'config')
  ]
  const changed = await Promise.all(files.map((file) => changedSince(file, since)))
  return changed.some(Boolean)
}

/** Whether Git's ignore rules may have changed between the two checkpoints, so a file absent
 *  from the earlier one may only have been ignored then. */
export async function turnUndoIgnoreRulesChanged(input: {
  target: CheckpointGitTarget
  beforeCommit: string
  afterCommit: string
  beforeCapturedAt: number
}): Promise<boolean> {
  const { target } = input
  const diff = await runCheckpointGit(target, [
    'diff',
    '--name-only',
    '-z',
    input.beforeCommit,
    input.afterCommit,
    '--',
    ':(top,glob)**/.gitignore'
  ])
  return diff.stdout.length > 0 || (await excludeFilesChangedSince(target, input.beforeCapturedAt))
}

/** Whether `fromCwd` sits in a repository nested in the workspace, now or in the earlier
 *  checkpoint, whose files a checkpoint never holds. */
export async function turnUndoInNestedRepository(input: {
  target: CheckpointGitTarget
  beforeCommit: string
  prefix: string
  fromCwd: string
}): Promise<boolean> {
  const parts = input.fromCwd.split('/').slice(0, -1)
  const ancestors = parts.map((_, index) => parts.slice(0, index + 1).join('/'))
  for (const ancestor of ancestors) {
    const marker = path.join(input.target.cwd, ...ancestor.split('/'), '.git')
    if (
      await lstat(marker).then(
        () => true,
        () => false
      )
    ) {
      return true
    }
  }
  const tree = await readTurnUndoTree(
    input.target,
    input.beforeCommit,
    ancestors.map((ancestor) => `${input.prefix}${ancestor}`)
  )
  return [...tree.values()].some((entry) => entry.mode === '160000')
}
