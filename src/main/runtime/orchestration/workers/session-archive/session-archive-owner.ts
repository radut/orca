import { readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { dispatchArchiveDir, openSessionArchiveRoot } from './session-archive-store'
import type { ArchiveTurnRef } from './session-archive-transfer'

// Who brought a Dispatch's archive to this host; only that caller may read it or add to it.
const OWNER_FILE = '.imported-by'

/** Whether `owner` brought this Dispatch's archive here (or no one did and nothing was archived here). */
export async function archiveOwnedBy(
  userDataPath: string,
  ref: ArchiveTurnRef,
  owner: string
): Promise<boolean> {
  const root = await openSessionArchiveRoot(userDataPath)
  const recorded = await readFile(
    join(dispatchArchiveDir(root, ref.taskId, ref.dispatchId), OWNER_FILE),
    'utf8'
  ).catch(() => null)
  return recorded !== null && recorded.trim() === owner
}

/**
 * Only an archive nobody wrote yet can be claimed: an import never takes over turns that are
 * already here (a worker's own, or another caller's). True when this call made the claim.
 */
export async function claimOwner(dispatchDir: string, owner: string): Promise<boolean> {
  const path = join(dispatchDir, OWNER_FILE)
  const recorded = await readFile(path, 'utf8').catch(() => null)
  if (recorded !== null) {
    if (recorded.trim() !== owner) {
      throw new Error('This archive was brought here by another coordinator.')
    }
    return false
  }
  if (await hasTurns(dispatchDir)) {
    throw new Error('This archive was written here; no import may add to it.')
  }
  await writeFile(path, `${owner}\n`, { flag: 'wx', mode: 0o600 })
  return true
}

/** A claim whose first import never committed leaves nothing behind. */
export async function dropOwnerIfEmpty(ref: ArchiveTurnRef, userDataPath: string): Promise<void> {
  const root = await openSessionArchiveRoot(userDataPath)
  const dispatchDir = dispatchArchiveDir(root, ref.taskId, ref.dispatchId)
  if (!(await hasTurns(dispatchDir))) {
    await rm(join(dispatchDir, OWNER_FILE), { force: true })
  }
}

async function hasTurns(dispatchDir: string): Promise<boolean> {
  const entries = await readdir(dispatchDir).catch(() => [])
  return entries.some((name) => name.startsWith('turn-'))
}

/** An archive a caller brought here; this host's own workers never publish into it. */
export async function isImportedArchive(dispatchDir: string): Promise<boolean> {
  return readFile(join(dispatchDir, OWNER_FILE), 'utf8').then(
    () => true,
    () => false
  )
}
