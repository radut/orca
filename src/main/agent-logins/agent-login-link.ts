// The default login file as a link to one login's copy. Agents save their login by writing a temp
// file and renaming it over the path, which replaces the link with a plain file: `reconcile` moves
// that file's contents back into the selected copy and links the path again.
import type { Stats } from 'node:fs'
import {
  copyFile,
  link,
  lstat,
  mkdir,
  readFile,
  readlink,
  rename,
  rm,
  rmdir,
  stat,
  symlink,
  utimes
} from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { basename, dirname, join, resolve } from 'node:path'
import { durableWriteTempPath, writeFileDurable } from '../filesystem/durable-file-write'

export type AgentLoginLinkState =
  /** The path resolves to the login's copy. */
  | 'linked'
  /** A plain file the agent saved in place of the link. */
  | 'detached'
  /** A link the person made to somewhere else. */
  | 'foreign-link'
  | 'missing'

const lstatOrNull = (path: string): Promise<Stats | null> => lstat(path).catch(() => null)
const statOrNull = (path: string): Promise<Stats | null> => stat(path).catch(() => null)

function isSameFile(a: Stats, b: Stats): boolean {
  return a.ino === b.ino && a.dev === b.dev
}

export async function agentLoginLinkState(
  path: string,
  loginFile: string
): Promise<AgentLoginLinkState> {
  const entry = await lstatOrNull(path)
  if (!entry) {
    return 'missing'
  }
  if (entry.isSymbolicLink()) {
    return resolve(dirname(path), await readlink(path)) === resolve(loginFile)
      ? 'linked'
      : 'foreign-link'
  }
  const target = await statOrNull(loginFile)
  // Windows without symlink rights links by hard link: the same file is still linked.
  return target && isSameFile(entry, target) ? 'linked' : 'detached'
}

async function saveLoginCopy(loginFile: string, contents: Uint8Array): Promise<void> {
  await mkdir(dirname(loginFile), { recursive: true, mode: 0o700 })
  await writeFileDurable(durableWriteTempPath(loginFile), loginFile, contents, 0o600)
}

/** Atomically point `path` at `loginFile`: a temp link renamed over the path, so a reader sees the
 *  old login or the new one, never neither. Windows without symlink rights falls back to a hard
 *  link, which needs the copy to exist. */
export async function pointAgentLoginAt(
  path: string,
  loginFile: string
): Promise<'symlink' | 'hardlink'> {
  await mkdir(dirname(path), { recursive: true })
  await mkdir(dirname(loginFile), { recursive: true, mode: 0o700 })
  const temp = join(dirname(path), `.${basename(path)}.orca-link-${process.pid}-${randomUUID()}`)
  let kind: 'symlink' | 'hardlink' = 'symlink'
  try {
    try {
      await symlink(loginFile, temp, 'file')
    } catch (error) {
      if (process.platform !== 'win32' || !(await statOrNull(loginFile))) {
        throw error
      }
      await link(loginFile, temp)
      kind = 'hardlink'
    }
    await rename(temp, path)
  } finally {
    await rm(temp, { force: true })
  }
  // A new modification time is how a running agent notices its login file changed.
  if (await statOrNull(loginFile)) {
    const now = new Date()
    await utimes(loginFile, now, now)
  }
  return kind
}

/** Save a plain file the agent wrote at `path` into `loginFile`, then link the path again. On
 *  Windows hard links a newer copy means the copy's own rename broke the link, so it wins. */
export async function reconcileAgentLogin(
  path: string,
  loginFile: string
): Promise<AgentLoginLinkState> {
  const state = await agentLoginLinkState(path, loginFile)
  if (state !== 'detached') {
    return state
  }
  const saved = await statOrNull(path)
  const copy = await statOrNull(loginFile)
  const copyWins = process.platform === 'win32' && copy && saved && copy.mtimeMs > saved.mtimeMs
  if (saved && !copyWins) {
    await saveLoginCopy(loginFile, await readFile(path))
  }
  await pointAgentLoginAt(path, loginFile)
  return 'linked'
}

/** Copy an existing default file into a login's copy, keeping the original untouched. */
export async function captureAgentLogin(path: string, loginFile: string): Promise<boolean> {
  const entry = await lstatOrNull(path)
  if (!entry?.isFile()) {
    return false
  }
  await mkdir(dirname(loginFile), { recursive: true, mode: 0o700 })
  await copyFile(path, `${loginFile}.orca-capture`)
  await rename(`${loginFile}.orca-capture`, loginFile)
  return true
}

/** Replace the link with a plain copy of the selected login: the agent's own file again. */
export async function restoreAgentLoginFile(path: string, loginFile: string | null): Promise<void> {
  const entry = await lstatOrNull(path)
  if (entry && !entry.isSymbolicLink() && !entry.isFile()) {
    throw new Error(`${path} is not a file`)
  }
  if (loginFile && (await statOrNull(loginFile))) {
    await writeFileDurable(durableWriteTempPath(path), path, await readFile(loginFile), 0o600)
    return
  }
  if (entry?.isSymbolicLink()) {
    await rm(path, { force: true })
  }
}

const LOCK_STALE_MS = 15_000

/** Hold the agent's own write lock (a `proper-lockfile` directory) while Orca swaps the link, so a
 *  login refresh can't land between saving the old file and linking the new one. */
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
