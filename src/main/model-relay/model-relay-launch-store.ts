import { z } from 'zod'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import type { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import type { ModelRelayLaunch, ModelRelayLaunchStore } from './model-relay-launch-tokens'

/** Launch tokens as sha256 hashes with what they stand for, so a restarted coordinator still
 *  answers the agents it served before: they paused while it was down and go on once it is back. */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS model_relay_launches (
  token_hash   TEXT PRIMARY KEY,
  launch_json  TEXT NOT NULL
);
`

const StoredLaunch = lazyZodSchema(() =>
  z.object({
    agent: z.enum(['claude', 'codex', 'job']),
    accountId: z.string().nullable(),
    environmentId: z.string().nullable(),
    dispatchId: z.string().nullable(),
    taskId: z.string().nullable().default(null),
    grantId: z.string().nullable(),
    peerFingerprint: z.string().nullable(),
    source: z.string().nullable(),
    branch: z.string().nullable().default(null),
    git: z
      .object({
        read: z.array(z.string()),
        push: z.string().nullable(),
        protectedBranches: z.array(z.string())
      })
      .nullable()
      .default(null),
    mayUseAccounts: z.union([z.literal('any'), z.array(z.string())]),
    issuedAt: z.number()
  })
)

export function modelRelayLaunchStore(db: OrchestrationDb): ModelRelayLaunchStore {
  db.db.exec(SCHEMA)
  return {
    save: (hash, launch) => {
      db.db
        .prepare(
          'INSERT OR REPLACE INTO model_relay_launches (token_hash, launch_json) VALUES (?, ?)'
        )
        .run(hash, JSON.stringify(launch))
    },
    delete: (hash) => {
      db.db.prepare('DELETE FROM model_relay_launches WHERE token_hash = ?').run(hash)
    },
    load: () => {
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the SELECT names exactly these two columns.
      const rows = db.db
        .prepare('SELECT token_hash, launch_json FROM model_relay_launches')
        .all() as {
        token_hash: string
        launch_json: string
      }[]
      const launches: [string, ModelRelayLaunch][] = []
      for (const row of rows) {
        try {
          const parsed = StoredLaunch.safeParse(JSON.parse(row.launch_json))
          if (parsed.success) {
            launches.push([row.token_hash, parsed.data])
          }
        } catch {
          // An unreadable row stands for no launch.
        }
      }
      return launches
    }
  }
}

/**
 * Revokes stored launches while the relay is not running, so a stop, abandon or host removal made
 * meanwhile still holds when it starts. Matched on what the launch was issued for.
 */
export function deleteStoredRelayLaunches(
  db: OrchestrationDb,
  match: { grantIds?: readonly string[]; environmentId?: string }
): number {
  db.db.exec(SCHEMA)
  let deleted = 0
  const remove = (field: string, value: string): void => {
    const result = db.db
      .prepare(
        `DELETE FROM model_relay_launches WHERE json_valid(launch_json) AND json_extract(launch_json, '$.${field}') = ?`
      )
      .run(value)
    deleted += Number(result.changes)
  }
  for (const grantId of match.grantIds ?? []) {
    remove('grantId', grantId)
  }
  if (match.environmentId !== undefined) {
    remove('environmentId', match.environmentId)
  }
  return deleted
}
