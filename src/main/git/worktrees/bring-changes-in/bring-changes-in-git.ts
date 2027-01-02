import { access, copyFile, lstat, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { gitExecFileAsync } from '../../command-runner/git-exec-file'
import {
  gitOptionsForWorktree,
  type GitRuntimeOptions
} from '../../command-runner/git-runtime-options'
import type { BringChangesInBlocker } from '../../../../shared/git/worktrees/bring-changes-in'

// Why a fixed identity: preview commits are never referenced, so they must not need the user's Git config.
export const PREVIEW_IDENTITY_ENV = {
  GIT_AUTHOR_NAME: 'Orca',
  GIT_AUTHOR_EMAIL: 'orca@localhost',
  GIT_COMMITTER_NAME: 'Orca',
  GIT_COMMITTER_EMAIL: 'orca@localhost'
}

export type GitRun = (
  cwd: string,
  args: string[],
  extra?: { env?: NodeJS.ProcessEnv; stdin?: string }
) => Promise<string>

export function createGitRun(options: GitRuntimeOptions): GitRun {
  return async (cwd, args, extra) => {
    const { stdout } = await gitExecFileAsync(args, {
      ...gitOptionsForWorktree(cwd, options),
      admissionTier: 'interactive',
      ...(extra?.env ? { env: { ...process.env, ...extra.env } } : {}),
      ...(extra?.stdin !== undefined ? { stdin: extra.stdin } : {})
    })
    return stdout
  }
}

export function firstLine(stdout: string): string {
  return stdout.split(/\r?\n/, 1)[0] ?? ''
}

export function nulFields(stdout: string): string[] {
  return stdout.split('\0').filter((field) => field.length > 0)
}

/** The repository's main checkout, from `git worktree list`; null for a bare repository. */
export async function resolveMainCheckoutPath(
  git: GitRun,
  worktreePath: string
): Promise<string | null> {
  const listing = await git(worktreePath, ['worktree', 'list', '--porcelain'])
  const firstBlock = listing.split(/\r?\n\r?\n/, 1)[0] ?? ''
  const lines = firstBlock.split(/\r?\n/)
  if (lines.includes('bare')) {
    return null
  }
  const worktreeLine = lines.find((line) => line.startsWith('worktree '))
  return worktreeLine ? path.resolve(worktreeLine.slice('worktree '.length)) : null
}

export function samePath(a: string, b: string): boolean {
  const left = path.resolve(a)
  const right = path.resolve(b)
  return process.platform === 'win32' || process.platform === 'darwin'
    ? left.toLowerCase() === right.toLowerCase()
    : left === right
}

const OPERATION_MARKERS = [
  ['MERGE_HEAD', 'merge'],
  ['rebase-merge', 'rebase'],
  ['rebase-apply', 'rebase'],
  ['CHERRY_PICK_HEAD', 'cherry-pick'],
  ['REVERT_HEAD', 'revert'],
  ['BISECT_LOG', 'bisect']
] as const

type OperationKind = (typeof OPERATION_MARKERS)[number][1]

/** A merge, rebase, cherry-pick, revert or bisect in progress in this checkout, if any. */
export async function readCheckoutOperation(
  git: GitRun,
  checkoutPath: string
): Promise<OperationKind | null> {
  const args = ['rev-parse', ...OPERATION_MARKERS.flatMap(([marker]) => ['--git-path', marker])]
  const paths = (await git(checkoutPath, args)).split(/\r?\n/)
  for (const [index, [, kind]] of OPERATION_MARKERS.entries()) {
    const markerPath = paths[index]
    const present =
      markerPath !== undefined &&
      markerPath !== '' &&
      (await access(path.resolve(checkoutPath, markerPath)).then(
        () => true,
        () => false
      ))
    if (present) {
      return kind
    }
  }
  return null
}

export function operationBlocker(kind: OperationKind): BringChangesInBlocker {
  return { kind: 'main-operation', operation: kind }
}

/** Every path `git status` reports as staged or modified (both sides of a rename). */
export function parsePorcelainChangedPaths(porcelain: string): Set<string> {
  const fields = porcelain.split('\0')
  const paths = new Set<string>()
  for (let index = 0; index < fields.length; index += 1) {
    const field = fields[index]
    if (field.length < 4) {
      continue
    }
    paths.add(field.slice(3))
    if (field[0] === 'R' || field[0] === 'C') {
      index += 1
      if (fields[index]) {
        paths.add(fields[index])
      }
    }
  }
  return paths
}

/** `diff-tree --name-status --no-renames -z` as path → status letter. */
export function parseNameStatus(stdout: string): Map<string, string> {
  const fields = stdout.split('\0')
  const statuses = new Map<string, string>()
  for (let index = 0; index + 1 < fields.length; index += 2) {
    if (fields[index]) {
      statuses.set(fields[index + 1], fields[index][0])
    }
  }
  return statuses
}

/**
 * Paths a write would create where something already sits: a file, link or folder at the path, or a
 * file or link where one of its folders must go. Ignored files count too: since Git 2.38
 * `read-tree -m -u` overwrites them silently, so this is their only protection.
 * A path the same write removes (tracked and unchanged) is not in the way.
 */
export async function findPathsInTheWay(
  root: string,
  createdPaths: readonly string[],
  removedPaths: readonly string[]
): Promise<string[]> {
  const removed = new Set(removedPaths)
  const inTheWay: string[] = []
  for (const createdPath of createdPaths) {
    const parts = createdPath.split('/')
    for (let depth = 1; depth <= parts.length; depth += 1) {
      const prefix = parts.slice(0, depth).join('/')
      if (removed.has(prefix)) {
        continue
      }
      const stat = await lstat(path.join(root, prefix)).catch((error: NodeJS.ErrnoException) =>
        error.code === 'ENOENT' ? null : error
      )
      if (stat === null) {
        break
      }
      if (stat instanceof Error || depth === parts.length || !stat.isDirectory()) {
        inTheWay.push(createdPath)
        break
      }
    }
  }
  return inTheWay
}

/** True when a file, folder or link occupies the path; `read-tree` still guards the rarer cases. */
export async function pathOccupied(root: string, relativePath: string): Promise<boolean> {
  try {
    await lstat(path.join(root, relativePath))
    return true
  } catch (error) {
    const code = error instanceof Error && 'code' in error ? error.code : undefined
    return code !== 'ENOENT' && code !== 'ENOTDIR'
  }
}

export type SourceSnapshot = {
  head: string
  /** The task's HEAD, or a commit on top of it holding its uncommitted files. */
  commit: string
  includesUncommitted: boolean
}

/**
 * The task checkout's files as Git would commit them with `git add -A`, written through a copy of its
 * index so the task's own index, files and branch are never touched. Ignored files stay out.
 */
export async function snapshotTaskCheckout(
  git: GitRun,
  worktreePath: string,
  message: string,
  commitEnv: NodeJS.ProcessEnv | undefined
): Promise<SourceSnapshot> {
  const head = firstLine(await git(worktreePath, ['rev-parse', '--verify', 'HEAD^{commit}']))
  const indexPath = path.resolve(
    worktreePath,
    firstLine(await git(worktreePath, ['rev-parse', '--git-path', 'index']))
  )
  const scratch = await mkdtemp(path.join(tmpdir(), 'orca-bring-changes-'))
  const env = { GIT_INDEX_FILE: path.join(scratch, 'index') }
  try {
    try {
      // Why copy: the real index keeps sparse and stat data, so `add -A` hashes only what changed.
      await copyFile(indexPath, env.GIT_INDEX_FILE)
    } catch {
      await git(worktreePath, ['read-tree', head], { env })
    }
    await git(worktreePath, ['add', '-A'], { env })
    const tree = firstLine(await git(worktreePath, ['write-tree'], { env }))
    const headTree = firstLine(await git(worktreePath, ['rev-parse', `${head}^{tree}`]))
    if (tree === headTree) {
      return { head, commit: head, includesUncommitted: false }
    }
    const commit = firstLine(
      await git(worktreePath, ['commit-tree', tree, '-p', head, '-m', message], {
        env: commitEnv
      })
    )
    return { head, commit, includesUncommitted: true }
  } finally {
    await rm(scratch, { recursive: true, force: true })
  }
}
