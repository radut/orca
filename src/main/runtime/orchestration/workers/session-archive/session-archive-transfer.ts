import { randomUUID } from 'node:crypto'
import { open, mkdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative } from 'node:path'
import {
  SESSION_ARCHIVE_MANIFEST_FILE,
  SessionArchiveManifest,
  type SessionArchiveFile
} from './session-archive-manifest'
import {
  dispatchArchiveDir,
  openSessionArchiveRoot,
  readLatestTurn,
  readVerifiedTurn,
  sha256File,
  turnDirName,
  type SessionArchiveRoot
} from './session-archive-store'

/** Raw bytes per chunk: base64 of it plus the request still fits a paired host's inbound frame. */
export const SESSION_ARCHIVE_CHUNK_BYTES = 512 * 1024
const IMPORT_DIR_PREFIX = '.staging-import-'

export type ArchiveTurnRef = { taskId: string; dispatchId: string }

/** What a host can say about its newest whole turn of a Dispatch, and whose root it is in. */
export async function describeLatestTurn(
  userDataPath: string,
  ref: ArchiveTurnRef
): Promise<{ rootId: string; manifest: SessionArchiveManifest | null }> {
  const root = await openSessionArchiveRoot(userDataPath)
  const latest = await readLatestTurn(dispatchArchiveDir(root, ref.taskId, ref.dispatchId))
  return { rootId: root.rootId, manifest: latest?.manifest ?? null }
}

/** One chunk of a file the turn's manifest lists; anything else is refused. */
export async function readTurnChunk(
  userDataPath: string,
  ref: ArchiveTurnRef & { turn: number; path: string; offset: number }
): Promise<{ contentBase64: string; eof: boolean }> {
  const root = await openSessionArchiveRoot(userDataPath)
  const dir = join(dispatchArchiveDir(root, ref.taskId, ref.dispatchId), turnDirName(ref.turn))
  const manifest = await readVerifiedTurn(dir)
  const file = manifest.files.find((entry) => entry.path === ref.path)
  if (!file || ref.offset < 0 || ref.offset > file.bytes) {
    throw new Error('The requested archive file is not part of that turn.')
  }
  const handle = await open(join(dir, ...file.path.split('/')), 'r')
  try {
    const length = Math.min(SESSION_ARCHIVE_CHUNK_BYTES, file.bytes - ref.offset)
    const buffer = Buffer.alloc(length)
    const { bytesRead } = await handle.read(buffer, 0, length, ref.offset)
    return {
      contentBase64: buffer.subarray(0, bytesRead).toString('base64'),
      eof: ref.offset + bytesRead >= file.bytes
    }
  } finally {
    await handle.close()
  }
}

/** Imports land in a private staging folder named by the import id this host hands out. */
export async function beginTurnImport(
  userDataPath: string,
  ref: ArchiveTurnRef
): Promise<{ rootId: string; importId: string }> {
  const root = await openSessionArchiveRoot(userDataPath)
  const importId = randomUUID()
  await mkdir(importDir(root, ref, importId), { recursive: true, mode: 0o700 })
  return { rootId: root.rootId, importId }
}

/** Appends one chunk; a chunk must start where the file ends, so a retried one is refused, not doubled. */
export async function writeTurnChunk(
  userDataPath: string,
  ref: ArchiveTurnRef & { importId: string; path: string; offset: number; contentBase64: string }
): Promise<void> {
  const root = await openSessionArchiveRoot(userDataPath)
  const base = importDir(root, ref, ref.importId)
  const target = join(base, ...ref.path.split('/'))
  const rel = relative(base, target)
  if (rel === '' || rel.startsWith('..') || isAbsolute(rel) || !SAFE_RELATIVE.test(ref.path)) {
    throw new Error('The archive file path is not a plain relative path.')
  }
  await mkdir(dirname(target), { recursive: true, mode: 0o700 })
  const size = await stat(target).then(
    (info) => info.size,
    () => 0
  )
  if (size !== ref.offset) {
    throw new Error(`The archive file ${ref.path} is at ${size} bytes, not ${ref.offset}.`)
  }
  await writeFile(target, Buffer.from(ref.contentBase64, 'base64'), { flag: 'a', mode: 0o600 })
}

/** Checks every file against the manifest, writes the manifest last and publishes the turn whole. */
export async function commitTurnImport(
  userDataPath: string,
  ref: ArchiveTurnRef & { importId: string; manifest: unknown }
): Promise<{ turn: number }> {
  const root = await openSessionArchiveRoot(userDataPath)
  const base = importDir(root, ref, ref.importId)
  const manifest = SessionArchiveManifest.parse(ref.manifest)
  if (manifest.taskId !== ref.taskId || manifest.dispatchId !== ref.dispatchId) {
    throw new Error('The imported manifest belongs to another Dispatch.')
  }
  try {
    await verifyFiles(base, manifest.files)
    await writeFile(join(base, SESSION_ARCHIVE_MANIFEST_FILE), JSON.stringify(manifest), {
      mode: 0o600
    })
    const target = join(
      dispatchArchiveDir(root, ref.taskId, ref.dispatchId),
      turnDirName(manifest.turn)
    )
    const exists = await stat(target).then(
      () => true,
      () => false
    )
    if (!exists) {
      await rename(base, target)
    }
    return { turn: manifest.turn }
  } finally {
    await rm(base, { recursive: true, force: true })
  }
}

async function verifyFiles(base: string, files: SessionArchiveFile[]): Promise<void> {
  for (const file of files) {
    const path = join(base, ...file.path.split('/'))
    if ((await sha256File(path).catch(() => '')) !== file.sha256) {
      throw new Error(`The imported archive file ${file.path} does not match its checksum.`)
    }
  }
}

function importDir(root: SessionArchiveRoot, ref: ArchiveTurnRef, importId: string): string {
  if (!SAFE_IMPORT_ID.test(importId)) {
    throw new Error('Unknown archive import.')
  }
  return join(
    dispatchArchiveDir(root, ref.taskId, ref.dispatchId),
    `${IMPORT_DIR_PREFIX}${importId}`
  )
}

const SAFE_IMPORT_ID = /^[0-9a-f-]{36}$/
const SAFE_RELATIVE = /^(?:[A-Za-z0-9._-]+\/)*[A-Za-z0-9._-]+$/
