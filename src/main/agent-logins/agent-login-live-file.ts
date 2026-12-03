// The agent's own login file stays a plain file: a switch saves it into the outgoing account's copy
// and copies the incoming copy over it. A link would let the agent write one account's refreshed
// login into another's copy, or empty a copy on logout.
import type { Stats } from 'node:fs'
import { createHash, randomUUID } from 'node:crypto'
import {
  chmod,
  chown,
  lstat,
  mkdir,
  readdir,
  readFile,
  readlink,
  rm,
  rmdir,
  stat,
  writeFile
} from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import {
  durableWriteTempPath,
  renameDurable,
  writeTempFileDurable
} from '../filesystem/durable-file-write'

const BACKUPS_KEPT = 10

const lstatOrNull = (path: string): Promise<Stats | null> => lstat(path).catch(() => null)
const statOrNull = (path: string): Promise<Stats | null> => stat(path).catch(() => null)

export const loginDigest = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex')

/** The digest of a plain file at `path`; null when missing, a link, or not a file. */
export async function liveLoginDigest(path: string): Promise<string | null> {
  const entry = await lstatOrNull(path)
  if (!entry?.isFile()) {
    return null
  }
  const bytes = await readFile(path).catch(() => null)
  return bytes ? loginDigest(bytes) : null
}

/** Where a link at `path` points, resolved; null when `path` is no link. */
export async function linkTarget(path: string): Promise<string | null> {
  const entry = await lstatOrNull(path)
  return entry?.isSymbolicLink() ? resolve(dirname(path), await readlink(path)) : null
}

/** Copy `path` into `dir` under a timestamped name and keep the newest few. */
async function keepBackup(path: string, dir: string): Promise<void> {
  if (!(await lstatOrNull(path))?.isFile()) {
    return
  }
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const name = basename(path)
  const copy = join(dir, `${stamp}-${randomUUID().slice(0, 8)}-${name}`)
  await writeFile(copy, await readFile(path), { mode: 0o600, flag: 'wx' })
  const kept = (await readdir(dir)).filter((entry) => entry.endsWith(`-${name}`)).sort()
  await Promise.all(
    kept.slice(0, Math.max(0, kept.length - BACKUPS_KEPT)).map((old) => rm(join(dir, old)))
  )
}

/** Replace `path` with `bytes` in one rename (temp in the same folder, fsynced), keeping the owner
 *  and owner mode bits of the file it replaces. A link at `path` is replaced, never written through. */
export async function writeLoginFileAtomic(
  path: string,
  bytes: Uint8Array,
  backupDir: string | null
): Promise<string> {
  await mkdir(dirname(path), { recursive: true })
  const before = await lstatOrNull(path)
  const plain = before?.isFile() ? before : null
  if (plain && backupDir) {
    await keepBackup(path, backupDir)
  }
  const temp = durableWriteTempPath(path)
  try {
    // The owner's bits only: another account's tokens must not inherit a looser mode.
    const mode = (plain ? plain.mode & 0o700 : 0) || 0o600
    await writeTempFileDurable(temp, bytes, mode)
    await chmod(temp, mode)
    if (plain && process.platform !== 'win32') {
      await chown(temp, plain.uid, plain.gid).catch(() => {
        // Only root may give a file away; Orca runs as the file's owner otherwise.
      })
    }
    await renameDurable(temp, path)
  } finally {
    await rm(temp, { force: true })
  }
  return loginDigest(bytes)
}

/** Put a copy of `source` at `path`. A missing copy (an account not signed in yet) moves the
 *  live file into the backups so the agent asks to sign in. Returns the new live digest. */
export async function copyLoginOver(
  source: string,
  path: string,
  backupDir: string
): Promise<string | null> {
  const bytes = await readFile(source).catch(() => null)
  if (bytes) {
    return writeLoginFileAtomic(path, bytes, backupDir)
  }
  await keepBackup(path, backupDir)
  await rm(path, { force: true })
  return null
}

/** Save the plain file at `path` into the copy `loginFile`, keeping the copy's previous bytes. */
export async function saveLiveLogin(path: string, loginFile: string): Promise<string | null> {
  const entry = await lstatOrNull(path)
  if (!entry?.isFile()) {
    return null
  }
  const bytes = await readFile(path)
  await mkdir(dirname(loginFile), { recursive: true, mode: 0o700 })
  await writeLoginFileAtomic(loginFile, bytes, join(dirname(loginFile), '.backups'))
  return loginDigest(bytes)
}

/** Older versions linked the path into a stored copy: put a plain copy of the link's target there
 *  instead. The target is never touched; a link to nothing is removed. */
export async function replaceLoginLink(path: string): Promise<'replaced' | 'removed' | 'none'> {
  const target = await linkTarget(path)
  if (!target) {
    return 'none'
  }
  const bytes = (await statOrNull(target))?.isFile() ? await readFile(target) : null
  if (!bytes) {
    await rm(path, { force: true })
    return 'removed'
  }
  await writeLoginFileAtomic(path, bytes, null)
  return 'replaced'
}

const LOCK_STALE_MS = 15_000

/** Hold the agent's own write lock (a `proper-lockfile` directory) while Orca swaps the file, so a
 *  login refresh can't land between saving the old file and copying the new one. */
export async function withAgentLoginLock<T>(
  lockDir: string | null,
  run: () => T | Promise<T>
): Promise<T> {
  if (!lockDir) {
    return run()
  }
  await mkdir(dirname(lockDir), { recursive: true })
  const deadline = Date.now() + 3_000
  for (;;) {
    try {
      await mkdir(lockDir)
      break
    } catch (error) {
      const held = await statOrNull(lockDir)
      if (held && Date.now() - held.mtimeMs > LOCK_STALE_MS) {
        await rm(lockDir, { recursive: true, force: true })
        continue
      }
      if (Date.now() > deadline) {
        throw error
      }
      await new Promise((done) => setTimeout(done, 50))
    }
  }
  try {
    return await run()
  } finally {
    await rmdir(lockDir).catch(() => {
      // Already released as stale by its owner.
    })
  }
}
