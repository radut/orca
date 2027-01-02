import { lstat, readdir, readlink, rm, rmdir } from 'node:fs/promises'
import path from 'node:path'
import { findPathsInTheWay, firstLine, pathOccupied, type GitRun } from './bring-changes-in-git'
import { errorMessage } from '../../../../shared/errors/error-message'

/** What one `read-tree -m -u` may write in the main checkout, captured before it runs. */
export type CheckoutWriteScope = {
  /** Every path whose content differs between the two trees. */
  paths: string[]
  /** Of `paths`, the ones the write creates and the ones it removes. */
  createdPaths: string[]
  removedPaths: string[]
  /** Each path's content before the write, as `currentObjectId` reads it. */
  before: (string | null)[]
  /** Folders the write may create, deepest first; they did not exist before. */
  createdDirs: string[]
  /** `git status` before the write; a restore must reproduce it. */
  statusBefore: string
}

export function readCheckoutStatus(git: GitRun, mainPath: string): Promise<string> {
  return git(mainPath, ['status', '--porcelain=v1', '-z', '--untracked-files=normal'])
}

async function missingParentDirs(root: string, relativePaths: string[]): Promise<string[]> {
  const dirs = new Set<string>()
  for (const relativePath of relativePaths) {
    let dir = path.posix.dirname(relativePath)
    while (dir !== '.' && dir !== '/' && !dirs.has(dir) && !(await pathOccupied(root, dir))) {
      dirs.add(dir)
      dir = path.posix.dirname(dir)
    }
  }
  return [...dirs].sort((a, b) => b.split('/').length - a.split('/').length)
}

export async function captureWriteScope(
  git: GitRun,
  mainPath: string,
  change: { paths: string[]; createdPaths: string[]; removedPaths: string[] }
): Promise<CheckoutWriteScope> {
  const before: (string | null)[] = []
  for (const filePath of change.paths) {
    before.push(await currentObjectId(git, mainPath, filePath))
  }
  return {
    ...change,
    before,
    createdDirs: await missingParentDirs(mainPath, change.createdPaths),
    statusBefore: await readCheckoutStatus(git, mainPath)
  }
}

async function removeIfEmpty(dir: string): Promise<void> {
  try {
    if ((await readdir(dir)).length === 0) {
      await rmdir(dir)
    }
  } catch {
    // Already gone, or holds files: leave it.
  }
}

/** Object ids for `<rev>:<path>` specs, null where the spec names nothing. */
export async function objectIds(
  git: GitRun,
  cwd: string,
  specs: string[]
): Promise<(string | null)[]> {
  // Why: batch mode reads one spec per line; a newline in a path would shift every later answer.
  if (specs.some((spec) => spec.includes('\n'))) {
    throw new Error('A path holds a line break.')
  }
  if (specs.length === 0) {
    return []
  }
  const out = await git(cwd, ['cat-file', '--batch-check=%(objectname)'], {
    stdin: `${specs.join('\n')}\n`
  })
  return out
    .split('\n')
    .slice(0, specs.length)
    .map((line) => (/^[0-9a-f]{40,64}$/.test(line) ? line : null))
}

/** The blob id Git would store for the file at this path now, or null when nothing is there. */
async function currentObjectId(
  git: GitRun,
  root: string,
  relativePath: string
): Promise<string | null> {
  const absolute = path.join(root, relativePath)
  const stat = await lstat(absolute).catch(() => null)
  if (!stat || stat.isDirectory()) {
    return null
  }
  if (stat.isSymbolicLink()) {
    const target = await readlink(absolute)
    return firstLine(await git(root, ['hash-object', '--stdin'], { stdin: target }))
  }
  return firstLine(await git(root, ['hash-object', '--', relativePath]))
}

/**
 * After a `read-tree -m -u` from `from` to `to` that failed: its index was never written, so the
 * index still holds each path's previous content. Only files that changed since the scope was
 * captured and now hold exactly `to`'s content were written by it; put those back and leave
 * anything else (a concurrent edit) alone.
 * Returns whether `git status` reads exactly as before.
 */
export async function restoreCheckoutFromIndex(
  git: GitRun,
  mainPath: string,
  to: string,
  scope: CheckoutWriteScope
): Promise<boolean> {
  try {
    const targets = await objectIds(
      git,
      mainPath,
      scope.paths.map((p) => `${to}:${p}`)
    )
    const indexed = await objectIds(
      git,
      mainPath,
      scope.paths.map((p) => `:${p}`)
    )
    const rewrite: string[] = []
    for (const [index, filePath] of scope.paths.entries()) {
      const current = await currentObjectId(git, mainPath, filePath)
      if (current === scope.before[index] || current !== targets[index]) {
        continue
      }
      if (indexed[index]) {
        rewrite.push(filePath)
      } else {
        await rm(path.join(mainPath, filePath), { force: true })
      }
    }
    for (const dir of scope.createdDirs) {
      await removeIfEmpty(path.join(mainPath, dir))
    }
    if (rewrite.length > 0) {
      await git(mainPath, ['checkout-index', '--force', '--quiet', '-z', '--stdin'], {
        stdin: `${rewrite.join('\0')}\0`
      })
    }
    return (await readCheckoutStatus(git, mainPath)) === scope.statusBefore
  } catch {
    return false
  }
}

/** Two-tree `read-tree -m -u`: moves only paths whose index and files still match `from`, and refuses otherwise. */
export async function moveCheckoutFiles(
  git: GitRun,
  mainPath: string,
  from: string,
  to: string,
  scope: CheckoutWriteScope
): Promise<{ ok: true } | { ok: false; message: string; restored: boolean; inTheWay?: string[] }> {
  const inTheWay = await findPathsInTheWay(mainPath, scope.createdPaths, scope.removedPaths)
  if (inTheWay.length > 0) {
    return { ok: false, message: 'Files are in the way.', restored: true, inTheWay }
  }
  // Why: stale stat data makes read-tree call an untouched file "not uptodate"; refresh never changes content.
  await git(mainPath, ['update-index', '-q', '--refresh']).catch(() => undefined)
  try {
    await git(mainPath, ['read-tree', '-m', '-u', from, to])
    return { ok: true }
  } catch (error) {
    const restored = await restoreCheckoutFromIndex(git, mainPath, to, scope)
    return { ok: false, message: errorMessage(error), restored }
  }
}
