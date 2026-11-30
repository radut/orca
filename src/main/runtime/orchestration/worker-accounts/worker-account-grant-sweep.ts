import { readdir, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { getAppEnvironment } from '../../../../shared/app-lifecycle/app-environment'
import type { OrchestrationDb } from '../db/orchestration-db'
import { grantsPeersDir } from './worker-account-grant-store'

// A start puts its grant first; one this old with no Dispatch never started.
const UNCLAIMED_GRACE_MS = 15 * 60_000

type GrantUse = { dispatch_id: string; release_state: string | null }

/** The Dispatches started on a grant and whether each one's terminal is gone for good. */
function grantUses(db: OrchestrationDb, grantId: string): GrantUse[] {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the SELECT names exactly these two columns.
  return db.db
    .prepare(
      `SELECT w.dispatch_id, r.release_state FROM worker_dispatches w
       LEFT JOIN worker_terminal_resources r ON r.owner_dispatch_id = w.dispatch_id
       WHERE json_valid(w.start_options) AND json_extract(w.start_options, '$.account.grantId') = ?`
    )
    .all(grantId) as GrantUse[]
}

/** No Dispatch on the grant can still resume, or none ever started on it. */
async function isSpent(
  db: OrchestrationDb,
  file: string,
  grantId: string,
  now: number
): Promise<boolean> {
  const uses = grantUses(db, grantId)
  if (uses.some((use) => use.release_state !== 'released')) {
    return false
  }
  return uses.length > 0 || now - (await stat(file)).mtimeMs >= UNCLAIMED_GRACE_MS
}

/**
 * Deletes the logins of workers that can no longer resume: every Dispatch started on the grant has
 * released its terminal, or none ever started. A long-lived token must not outlive its work on disk.
 */
export async function sweepWorkerAccountGrants(
  db: OrchestrationDb,
  userDataPath: string = getAppEnvironment().getPath('userData'),
  now: number = Date.now()
): Promise<string[]> {
  let peers: string[]
  try {
    peers = await readdir(grantsPeersDir(userDataPath))
  } catch {
    return []
  }
  const removed: string[] = []
  for (const peerDir of peers) {
    const dir = join(grantsPeersDir(userDataPath), peerDir, 'grants')
    const names = await readdir(dir).catch(() => [] as string[])
    for (const name of names.filter((entry) => entry.endsWith('.json'))) {
      const grantId = name.slice(0, -'.json'.length)
      if (await isSpent(db, join(dir, name), grantId, now)) {
        await rm(join(dir, name), { force: true })
        removed.push(grantId)
      }
    }
  }
  return removed
}
