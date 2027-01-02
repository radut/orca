import type { OrchestrationDb } from '../orchestration-db'

/** The relay client certificate this coordinator last issued to each host, under its pairing. */
export const HOST_RELAY_CERT_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS host_relay_certs (
  environment_id    TEXT PRIMARY KEY,
  peer_fingerprint  TEXT NOT NULL,
  not_before        TEXT NOT NULL,
  not_after         TEXT NOT NULL,
  relay_url         TEXT NOT NULL,
  issued_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
`

export type IssuedRelayCert = {
  environmentId: string
  peerFingerprint: string
  notBefore: string
  notAfter: string
  relayUrl: string
}

export function getIssuedRelayCert(
  db: OrchestrationDb,
  environmentId: string
): IssuedRelayCert | null {
  const row = db.db
    .prepare('SELECT * FROM host_relay_certs WHERE environment_id = ?')
    .get(environmentId)
  if (!row) {
    return null
  }
  const text = (key: string) => (typeof row[key] === 'string' ? row[key] : '')
  return {
    environmentId,
    peerFingerprint: text('peer_fingerprint'),
    notBefore: text('not_before'),
    notAfter: text('not_after'),
    relayUrl: text('relay_url')
  }
}

export function listIssuedRelayCerts(db: OrchestrationDb): IssuedRelayCert[] {
  return db.db
    .prepare('SELECT environment_id FROM host_relay_certs')
    .all()
    .flatMap((row) =>
      typeof row.environment_id === 'string'
        ? (getIssuedRelayCert(db, row.environment_id) ?? [])
        : []
    )
}

export function recordIssuedRelayCert(db: OrchestrationDb, cert: IssuedRelayCert): void {
  db.db
    .prepare(
      `INSERT INTO host_relay_certs (environment_id, peer_fingerprint, not_before, not_after, relay_url)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(environment_id) DO UPDATE SET peer_fingerprint = excluded.peer_fingerprint,
         not_before = excluded.not_before, not_after = excluded.not_after,
         relay_url = excluded.relay_url,
         issued_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`
    )
    .run(cert.environmentId, cert.peerFingerprint, cert.notBefore, cert.notAfter, cert.relayUrl)
}

/** Forgets a host's certificate record (unjoin, left): it is not renewed again. */
export function forgetIssuedRelayCert(db: OrchestrationDb, environmentId: string): void {
  db.db.prepare('DELETE FROM host_relay_certs WHERE environment_id = ?').run(environmentId)
}
