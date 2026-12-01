import type { OrchestrationDb } from '../orchestration-db'

/** The highest leader term this host has seen from each coordinator identity (by home fingerprint). Created with
 *  the tables on open, so no version step is needed. */
export const COORDINATOR_EPOCH_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS coordinator_epochs (
  home_fingerprint TEXT PRIMARY KEY,
  highest_epoch    INTEGER NOT NULL CHECK(highest_epoch >= 1),
  raised_at        TEXT NOT NULL DEFAULT (datetime('now'))
);
`

export type CoordinatorEpochAdmission =
  | { admitted: true; highestEpoch: number; raised: boolean }
  | { admitted: false; highestEpoch: number }

/** 0 when this identity never sent a term. */
export function readHighestEpoch(db: OrchestrationDb, homeFingerprint: string): number {
  const row = db.db
    .prepare('SELECT highest_epoch FROM coordinator_epochs WHERE home_fingerprint = ?')
    .get(homeFingerprint)
  return row ? Number(row.highest_epoch) : 0
}

/**
 * Admits a call from this coordinator identity's term `epoch` (absent = 0, a coordinator that knows no terms).
 * A higher term is recorded before the call runs (one conditional upsert, so it only ever rises), and from then on
 * every lower term is refused, also across restarts.
 */
export function admitCoordinatorEpoch(
  db: OrchestrationDb,
  homeFingerprint: string,
  epoch: number | undefined
): CoordinatorEpochAdmission {
  const raised =
    epoch !== undefined &&
    db.db
      .prepare(
        `INSERT INTO coordinator_epochs (home_fingerprint, highest_epoch) VALUES (?, ?)
         ON CONFLICT(home_fingerprint) DO UPDATE SET highest_epoch = excluded.highest_epoch, raised_at = datetime('now')
         WHERE excluded.highest_epoch > coordinator_epochs.highest_epoch`
      )
      .run(homeFingerprint, epoch).changes > 0
  const highestEpoch = readHighestEpoch(db, homeFingerprint)
  return (epoch ?? 0) < highestEpoch
    ? { admitted: false, highestEpoch }
    : { admitted: true, highestEpoch, raised }
}
