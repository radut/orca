// The default login file as a link to one login's copy. Agents save their login by writing a temp
// file and renaming it over the path, which replaces the link with a plain file: `reconcile` moves
// that file's contents back into the selected copy and links the path again.
import {
  copyFileSync,
  existsSync,
  linkSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
  renameSync,
  rmdirSync,
  rmSync,
  statSync,
  symlinkSync,
  utimesSync,
  type Stats
} from 'node:fs'
import { randomUUID } from 'node:crypto'
import { basename, dirname, join, resolve } from 'node:path'
import { writeFileAtomically } from '../filesystem/atomic-file-publication'

export type AgentLoginLinkState =
  /** The path resolves to the login's copy. */
  | 'linked'
  /** A plain file the agent saved in place of the link. */
  | 'detached'
  /** A link the person made to somewhere else. */
  | 'foreign-link'
  | 'missing'

function lstatOrNull(path: string): Stats | null {
  try {
    return lstatSync(path)
  } catch {
    return null
  }
}

function statOrNull(path: string): Stats | null {
  try {
    return statSync(path)
  } catch {
    return null
  }
}

function isSameFile(a: Stats, b: Stats): boolean {
  return a.ino === b.ino && a.dev === b.dev
}

export function agentLoginLinkState(path: string, loginFile: string): AgentLoginLinkState {
  const entry = lstatOrNull(path)
  if (!entry) {
    return 'missing'
  }
  if (entry.isSymbolicLink()) {
    return resolve(dirname(path), readlinkSync(path)) === resolve(loginFile)
      ? 'linked'
      : 'foreign-link'
  }
  const target = statOrNull(loginFile)
  // Windows without symlink rights links by hard link: the same file is still linked.
  return target && isSameFile(entry, target) ? 'linked' : 'detached'
}

/** Atomically point `path` at `loginFile`: a temp link renamed over the path, so a reader sees the
 *  old login or the new one, never neither. Windows without symlink rights falls back to a hard
 *  link, which needs the copy to exist. */
export function pointAgentLoginAt(path: string, loginFile: string): 'symlink' | 'hardlink' {
  mkdirSync(dirname(path), { recursive: true })
  mkdirSync(dirname(loginFile), { recursive: true, mode: 0o700 })
  const temp = join(dirname(path), `.${basename(path)}.orca-link-${process.pid}-${randomUUID()}`)
  let kind: 'symlink' | 'hardlink' = 'symlink'
  try {
    try {
      symlinkSync(loginFile, temp, 'file')
    } catch (error) {
      if (process.platform !== 'win32' || !existsSync(loginFile)) {
        throw error
      }
      linkSync(loginFile, temp)
      kind = 'hardlink'
    }
    renameSync(temp, path)
  } finally {
    rmSync(temp, { force: true })
  }
  // A new modification time is how a running agent notices its login file changed.
  if (existsSync(loginFile)) {
    const now = new Date()
    utimesSync(loginFile, now, now)
  }
  return kind
}

/** Save a plain file the agent wrote at `path` into `loginFile`, then link the path again. On
 *  Windows hard links a newer copy means the copy's own rename broke the link, so it wins. */
export function reconcileAgentLogin(path: string, loginFile: string): AgentLoginLinkState {
  const state = agentLoginLinkState(path, loginFile)
  if (state !== 'detached') {
    return state
  }
  const saved = statOrNull(path)
  const copy = statOrNull(loginFile)
  const copyWins = process.platform === 'win32' && copy && saved && copy.mtimeMs > saved.mtimeMs
  if (saved && !copyWins) {
    mkdirSync(dirname(loginFile), { recursive: true, mode: 0o700 })
    writeFileAtomically(loginFile, readFileSync(path), { mode: 0o600 })
  }
  pointAgentLoginAt(path, loginFile)
  return 'linked'
}

/** Copy an existing default file into a login's copy, keeping the original untouched. */
export function captureAgentLogin(path: string, loginFile: string): boolean {
  const entry = lstatOrNull(path)
  if (!entry?.isFile()) {
    return false
  }
  mkdirSync(dirname(loginFile), { recursive: true, mode: 0o700 })
  copyFileSync(path, `${loginFile}.orca-capture`)
  renameSync(`${loginFile}.orca-capture`, loginFile)
  return true
}

/** Replace the link with a plain copy of the selected login: the agent's own file again. */
export function restoreAgentLoginFile(path: string, loginFile: string | null): void {
  const entry = lstatOrNull(path)
  if (entry && !entry.isSymbolicLink() && !entry.isFile()) {
    throw new Error(`${path} is not a file`)
  }
  if (loginFile && existsSync(loginFile)) {
    writeFileAtomically(path, readFileSync(loginFile), { mode: 0o600 })
    return
  }
  if (entry?.isSymbolicLink()) {
    rmSync(path, { force: true })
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
  mkdirSync(dirname(lockDir), { recursive: true })
  const deadline = Date.now() + 3_000
  for (;;) {
    try {
      mkdirSync(lockDir)
      break
    } catch (error) {
      const held = statOrNull(lockDir)
      if (held && Date.now() - held.mtimeMs > LOCK_STALE_MS) {
        rmSync(lockDir, { recursive: true, force: true })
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
    try {
      rmdirSync(lockDir)
    } catch {
      // Already released as stale by its owner.
    }
  }
}
