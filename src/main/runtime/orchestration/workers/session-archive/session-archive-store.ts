import { createHash, randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { chmod, mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import {
  SESSION_ARCHIVE_MANIFEST_FILE,
  SessionArchiveManifest,
  type SessionArchiveFile
} from './session-archive-manifest'

/** Where turns are archived: a root shared by every host that may resume them (CephFS), else this host's own. */
export const SESSION_ARCHIVE_DIR_ENV = 'ORCA_SESSION_ARCHIVE_DIR'
const ROOT_ID_FILE = '.archive-root-id'
const TURN_DIR_PREFIX = 'turn-'
const STAGING_DIR_PREFIX = '.staging-'
/** The last turn and the one before it: a turn killed while it was written still leaves one whole. */
const KEPT_TURNS = 2
// Transcripts hold tool output, which can include secrets.
const PRIVATE_DIR_MODE = 0o700
const SAFE_ID = /^[A-Za-z0-9_-]{1,128}$/

export type SessionArchiveRoot = { path: string; rootId: string; shared: boolean }

export function resolveSessionArchiveRootPath(userDataPath: string): {
  path: string
  shared: boolean
} {
  const configured = process.env[SESSION_ARCHIVE_DIR_ENV]?.trim()
  return configured
    ? { path: configured, shared: true }
    : { path: join(userDataPath, 'session-archive'), shared: false }
}

/** Opens the root, giving it an id on first use so hosts can tell whether they share one. */
export async function openSessionArchiveRoot(userDataPath: string): Promise<SessionArchiveRoot> {
  const { path, shared } = resolveSessionArchiveRootPath(userDataPath)
  await mkdir(path, { recursive: true, mode: PRIVATE_DIR_MODE })
  const idPath = join(path, ROOT_ID_FILE)
  const existing = await readFile(idPath, 'utf8').catch(() => '')
  if (existing.trim()) {
    return { path, rootId: existing.trim(), shared }
  }
  const rootId = randomUUID()
  // `wx`: two hosts opening a fresh shared root at once keep the first id.
  await writeFile(idPath, `${rootId}\n`, { flag: 'wx', mode: 0o600 }).catch(() => undefined)
  const settled = (await readFile(idPath, 'utf8')).trim()
  return { path, rootId: settled, shared }
}

export function dispatchArchiveDir(root: SessionArchiveRoot, taskId: string, dispatchId: string) {
  if (!SAFE_ID.test(taskId) || !SAFE_ID.test(dispatchId)) {
    throw new Error('Session archive ids must be plain identifiers.')
  }
  return join(root.path, taskId, dispatchId)
}

/** A staging folder for one turn; `commitTurn` makes it visible whole or not at all. */
export async function beginTurn(dispatchDir: string): Promise<string> {
  await mkdir(dispatchDir, { recursive: true, mode: PRIVATE_DIR_MODE })
  const staging = join(dispatchDir, `${STAGING_DIR_PREFIX}${randomUUID()}`)
  await mkdir(staging, { mode: PRIVATE_DIR_MODE })
  return staging
}

export async function commitTurn(
  dispatchDir: string,
  staging: string,
  turn: number
): Promise<string> {
  const target = join(dispatchDir, turnDirName(turn))
  await rm(target, { recursive: true, force: true })
  await rename(staging, target)
  await chmod(target, PRIVATE_DIR_MODE)
  await pruneTurns(dispatchDir)
  return target
}

export async function abandonTurn(staging: string): Promise<void> {
  await rm(staging, { recursive: true, force: true })
}

/** Checksums of every file under the staging folder except the manifest, written last. */
export async function checksumTurnFiles(staging: string): Promise<SessionArchiveFile[]> {
  const files: SessionArchiveFile[] = []
  for (const path of await listFiles(staging)) {
    const rel = relative(staging, path).split(sep).join('/')
    if (rel === SESSION_ARCHIVE_MANIFEST_FILE) {
      continue
    }
    files.push({ path: rel, sha256: await sha256File(path), bytes: (await stat(path)).size })
  }
  return files.sort((left, right) => left.path.localeCompare(right.path))
}

/** The newest whole turn of a Dispatch whose files all match their checksums, or null. */
export async function readLatestTurn(
  dispatchDir: string
): Promise<{ dir: string; manifest: SessionArchiveManifest } | null> {
  for (const turn of await listTurns(dispatchDir)) {
    const dir = join(dispatchDir, turnDirName(turn))
    const verified = await readVerifiedTurn(dir).catch(() => null)
    if (verified) {
      return { dir, manifest: verified }
    }
  }
  return null
}

export async function readVerifiedTurn(dir: string): Promise<SessionArchiveManifest> {
  const raw: unknown = JSON.parse(await readFile(join(dir, SESSION_ARCHIVE_MANIFEST_FILE), 'utf8'))
  const manifest = SessionArchiveManifest.parse(raw)
  for (const file of manifest.files) {
    const path = join(dir, ...file.path.split('/'))
    if (relative(dir, path).startsWith('..') || (await sha256File(path)) !== file.sha256) {
      throw new Error(`Session archive file ${file.path} does not match its checksum.`)
    }
  }
  return manifest
}

async function pruneTurns(dispatchDir: string): Promise<void> {
  const turns = await listTurns(dispatchDir)
  for (const turn of turns.slice(KEPT_TURNS)) {
    await rm(join(dispatchDir, turnDirName(turn)), { recursive: true, force: true })
  }
}

/** Turn numbers, newest first. */
async function listTurns(dispatchDir: string): Promise<number[]> {
  const entries = await readdir(dispatchDir, { withFileTypes: true }).catch(() => [])
  return entries
    .filter((entry) => entry.isDirectory() && entry.name.startsWith(TURN_DIR_PREFIX))
    .map((entry) => Number.parseInt(entry.name.slice(TURN_DIR_PREFIX.length), 10))
    .filter((turn) => Number.isSafeInteger(turn))
    .sort((left, right) => right - left)
}

function turnDirName(turn: number): string {
  return `${TURN_DIR_PREFIX}${String(turn).padStart(6, '0')}`
}

async function listFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true })
  const nested = await Promise.all(
    entries.map((entry) => {
      const path = join(dir, entry.name)
      return entry.isDirectory() ? listFiles(path) : Promise.resolve(entry.isFile() ? [path] : [])
    })
  )
  return nested.flat()
}

export function sha256File(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    createReadStream(path)
      .on('data', (chunk) => hash.update(chunk))
      .on('error', reject)
      .on('end', () => resolve(hash.digest('hex')))
  })
}
