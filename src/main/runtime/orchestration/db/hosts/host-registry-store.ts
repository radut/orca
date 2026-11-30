import { z } from 'zod'
import type { OrchestrationDb } from '../orchestration-db'
import { runLifecycleWriteTransaction } from '../lifecycle-write-transaction-runner'
import {
  HOST_CLASSES,
  HOST_TRUST_TIERS,
  WORK_WEIGHTS,
  defaultHostSettings,
  type HostFacts,
  type HostSettings
} from '../../../../../shared/orchestration/hosts/host-registry-contract'

/** One row per host this coordinator has settings or facts for; created with the tables on open.
 *  Settings are the owner's; facts are what the host last said about itself. */
export const HOST_REGISTRY_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS host_registry (
  environment_id     TEXT PRIMARY KEY,
  host_class         TEXT NOT NULL,
  accepts            TEXT NOT NULL,
  trust              TEXT NOT NULL CHECK(trust IN ('owner', 'restricted', 'none')),
  labels             TEXT NOT NULL DEFAULT '{}',
  max_workers        INTEGER,
  installation_id    TEXT,
  identity_changed_at TEXT,
  facts              TEXT,
  updated_at         TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Which host a start with a request ID was placed on, so its retry goes to the same one.
CREATE TABLE IF NOT EXISTS host_placements (
  request_key        TEXT PRIMARY KEY,
  environment_id     TEXT NOT NULL,
  created_at         TEXT NOT NULL DEFAULT (datetime('now'))
);
`

type HostRow = {
  environment_id: string
  host_class: string
  accepts: string
  trust: string
  labels: string
  max_workers: number | null
  installation_id: string | null
  identity_changed_at: string | null
  facts: string | null
}

export type StoredHost = HostSettings & {
  environmentId: string
  installationId: string | null
  identityChangedAt: string | null
  facts: HostFacts | null
}

const Labels = z.record(z.string(), z.string())
const Facts = z.object({
  os: z.string().nullable(),
  appVersion: z.string().nullable(),
  machineName: z.string().nullable(),
  installationId: z.string().nullable(),
  agents: z.array(z.string()).nullable(),
  observedAt: z.string()
})

function parseJson<T>(schema: z.ZodType<T>, text: string | null): T | null {
  if (text === null) {
    return null
  }
  try {
    const parsed = schema.safeParse(JSON.parse(text))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

function fromRow(row: HostRow): StoredHost {
  const defaults = defaultHostSettings(row.environment_id)
  const accepts = row.accepts
    .split(',')
    .flatMap((weight) => WORK_WEIGHTS.filter((known) => known === weight))
  return {
    environmentId: row.environment_id,
    hostClass: HOST_CLASSES.find((c) => c === row.host_class) ?? defaults.hostClass,
    accepts,
    trust: HOST_TRUST_TIERS.find((t) => t === row.trust) ?? 'none',
    labels: parseJson(Labels, row.labels) ?? {},
    maxWorkers: row.max_workers,
    installationId: row.installation_id,
    identityChangedAt: row.identity_changed_at,
    facts: parseJson(Facts, row.facts)
  }
}

export function getStoredHost(db: OrchestrationDb, environmentId: string): StoredHost | null {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: SELECT * over this table returns exactly its row shape.
  const row = db.db
    .prepare('SELECT * FROM host_registry WHERE environment_id = ?')
    .get(environmentId) as HostRow | undefined
  return row ? fromRow(row) : null
}

export function listStoredHosts(db: OrchestrationDb): StoredHost[] {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: SELECT * over this table returns exactly its row shape.
  const rows = db.db.prepare('SELECT * FROM host_registry').all() as HostRow[]
  return rows.map(fromRow)
}

/** The host's settings, its defaults when the owner never set any. */
export function hostSettings(db: OrchestrationDb, environmentId: string): HostSettings {
  return getStoredHost(db, environmentId) ?? defaultHostSettings(environmentId)
}

export function writeHostSettings(
  db: OrchestrationDb,
  environmentId: string,
  settings: HostSettings
): void {
  db.db
    .prepare(
      `INSERT INTO host_registry (environment_id, host_class, accepts, trust, labels, max_workers)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(environment_id) DO UPDATE SET
         host_class = excluded.host_class, accepts = excluded.accepts, trust = excluded.trust,
         labels = excluded.labels, max_workers = excluded.max_workers,
         identity_changed_at = CASE WHEN excluded.trust = host_registry.trust
           THEN host_registry.identity_changed_at ELSE NULL END,
         updated_at = datetime('now')`
    )
    .run(
      environmentId,
      settings.hostClass,
      settings.accepts.join(','),
      settings.trust,
      JSON.stringify(settings.labels),
      settings.maxWorkers
    )
}

/**
 * Records what the host said about itself. The first installation ID it reports is its identity;
 * a different one later is another machine (or a re-imaged one) behind the same pairing, so its
 * trust drops to none until the owner sets it again.
 */
export function recordHostFacts(
  db: OrchestrationDb,
  environmentId: string,
  facts: HostFacts
): { identityChanged: boolean } {
  return runLifecycleWriteTransaction(db.db, 'host_registry_facts', () => {
    const stored = getStoredHost(db, environmentId)
    const settings = stored ?? defaultHostSettings(environmentId)
    if (!stored) {
      writeHostSettings(db, environmentId, settings)
    }
    const changed =
      !!stored?.installationId &&
      !!facts.installationId &&
      stored.installationId !== facts.installationId
    db.db
      .prepare(
        `UPDATE host_registry SET facts = ?1,
           trust = CASE WHEN ?2 THEN 'none' ELSE trust END,
           installation_id = CASE WHEN ?2 THEN ?3 ELSE COALESCE(installation_id, ?3) END,
           identity_changed_at = CASE WHEN ?2 THEN datetime('now') ELSE identity_changed_at END
         WHERE environment_id = ?4`
      )
      .run(JSON.stringify(facts), changed ? 1 : 0, facts.installationId, environmentId)
    return { identityChanged: changed }
  })
}

const PLACEMENT_KEEP_DAYS = 7

/** The host an earlier try of this request was placed on, or records this one; first write wins. */
export function claimHostPlacement(
  db: OrchestrationDb,
  requestKey: string,
  environmentId: string
): string {
  return runLifecycleWriteTransaction(db.db, 'host_placement_claim', () => {
    db.db
      .prepare(`DELETE FROM host_placements WHERE created_at < datetime('now', ?)`)
      .run(`-${PLACEMENT_KEEP_DAYS} days`)
    db.db
      .prepare(
        'INSERT INTO host_placements (request_key, environment_id) VALUES (?, ?) ON CONFLICT DO NOTHING'
      )
      .run(requestKey, environmentId)
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the row was just written or already there.
    const row = db.db
      .prepare('SELECT environment_id FROM host_placements WHERE request_key = ?')
      .get(requestKey) as { environment_id: string }
    return row.environment_id
  })
}

export function findHostPlacement(db: OrchestrationDb, requestKey: string): string | null {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: one TEXT column or no row.
  const row = db.db
    .prepare('SELECT environment_id FROM host_placements WHERE request_key = ?')
    .get(requestKey) as { environment_id: string } | undefined
  return row?.environment_id ?? null
}
