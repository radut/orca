import { randomUUID } from 'node:crypto'
import { chmod, lstat, mkdir, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { TURN_UNDO_MAX_FILE_BYTES, type TurnUndoSide } from './turn-undo-plan'

const isWindows = process.platform === 'win32'

function errorCode(error: unknown): string | undefined {
  return typeof error === 'object' && error !== null && 'code' in error
    ? String(error.code)
    : undefined
}

/** The file at `absolute` now; Windows has no exec bit, so it reads as `executableHint`. */
export async function readTurnUndoDiskSide(
  absolute: string,
  executableHint: boolean
): Promise<TurnUndoSide> {
  let stats
  try {
    stats = await lstat(absolute)
  } catch (error) {
    const code = errorCode(error)
    if (code === 'ENOENT') {
      return { kind: 'missing' }
    }
    // A file where a parent directory should be.
    if (code === 'ENOTDIR') {
      return { kind: 'other' }
    }
    throw error
  }
  // Symlinks and hardlinks: writing a new file would cut the link the person made.
  if (!stats.isFile() || stats.nlink > 1) {
    return { kind: 'other' }
  }
  if (stats.size > TURN_UNDO_MAX_FILE_BYTES) {
    return { kind: 'large' }
  }
  return {
    kind: 'file',
    bytes: await readFile(absolute),
    executable: isWindows ? executableHint : (stats.mode & 0o111) !== 0
  }
}

const inside = (root: string, candidate: string): boolean => {
  const relative = path.relative(root, candidate)
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
}

/** Whether `absolute`'s nearest existing directory resolves inside `root`, so no symlinked
 *  parent carries a write outside the workspace. */
export async function isTurnUndoPathContained(root: string, absolute: string): Promise<boolean> {
  const realRoot = await realpath(root)
  let directory = path.dirname(absolute)
  for (;;) {
    try {
      return inside(realRoot, await realpath(directory))
    } catch (error) {
      if (errorCode(error) !== 'ENOENT') {
        return false
      }
    }
    const parent = path.dirname(directory)
    if (parent === directory || !inside(root, parent)) {
      return false
    }
    directory = parent
  }
}

const sameDisk = (a: TurnUndoSide, b: TurnUndoSide): boolean =>
  a.kind === b.kind && (a.kind !== 'file' || (b.kind === 'file' && a.bytes.equals(b.bytes)))

/** Replace or remove `absolute` only if it still holds `expected`; false when it changed meanwhile. */
export async function writeTurnUndoFile(
  absolute: string,
  expected: TurnUndoSide,
  next: { bytes: Buffer; executable: boolean } | null
): Promise<boolean> {
  const hint = expected.kind === 'file' ? expected.executable : false
  if (next === null) {
    if (!sameDisk(await readTurnUndoDiskSide(absolute, hint), expected)) {
      return false
    }
    await rm(absolute)
    return true
  }
  if (!sameDisk(await readTurnUndoDiskSide(absolute, hint), expected)) {
    return false
  }
  await mkdir(path.dirname(absolute), { recursive: true })
  const temporary = path.join(
    path.dirname(absolute),
    `.${path.basename(absolute)}.orca-undo-${randomUUID().slice(0, 8)}`
  )
  try {
    await writeFile(temporary, next.bytes, { flag: 'wx' })
    if (!isWindows) {
      // Keep the person's read/write bits; only the exec bit follows the checkpoint.
      const base = (await lstat(absolute).catch(() => null))?.mode ?? 0o644
      const readWrite = base & 0o666
      await chmod(temporary, next.executable ? readWrite | ((readWrite & 0o444) >> 2) : readWrite)
    }
    // The person's editor may have saved since the plan; check last, just before the swap.
    if (!sameDisk(await readTurnUndoDiskSide(absolute, hint), expected)) {
      return false
    }
    await rename(temporary, absolute)
    return true
  } finally {
    await rm(temporary, { force: true }).catch(() => undefined)
  }
}
