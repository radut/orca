import type { OrchestrationDb } from '../orchestration-db'

/** Work a remote home owns that this host paused because it lost the coordinator's relay: with no route
 *  to model or forge APIs it could only fail. Released by the host itself once the relay answers.
 *  Kept on disk so a restart never leaves a paused agent nobody resumes. Created with the tables on open. */
export const RELAY_PAUSE_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS relay_pauses (
  dispatch_id  TEXT PRIMARY KEY,
  pty_id       TEXT NOT NULL,
  paused_at    TEXT NOT NULL
);
`

export type RelayPause = { dispatchId: string; ptyId: string; pausedAt: string }

export function listRelayPauses(db: OrchestrationDb): RelayPause[] {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the select names exactly these columns.
  const rows = db.db
    .prepare('SELECT dispatch_id, pty_id, paused_at FROM relay_pauses ORDER BY rowid')
    .all() as { dispatch_id: string; pty_id: string; paused_at: string }[]
  return rows.map((row) => ({
    dispatchId: row.dispatch_id,
    ptyId: row.pty_id,
    pausedAt: row.paused_at
  }))
}

/** One pause per dispatch: a second relay loss keeps the first PTY it recorded. */
export function addRelayPause(db: OrchestrationDb, pause: RelayPause): RelayPause {
  db.db
    .prepare('INSERT OR IGNORE INTO relay_pauses (dispatch_id, pty_id, paused_at) VALUES (?, ?, ?)')
    .run(pause.dispatchId, pause.ptyId, pause.pausedAt)
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the row was just ensured; the select names its columns.
  const row = db.db
    .prepare('SELECT dispatch_id, pty_id, paused_at FROM relay_pauses WHERE dispatch_id = ?')
    .get(pause.dispatchId) as { dispatch_id: string; pty_id: string; paused_at: string }
  return { dispatchId: row.dispatch_id, ptyId: row.pty_id, pausedAt: row.paused_at }
}

export function removeRelayPause(db: OrchestrationDb, dispatchId: string): void {
  db.db.prepare('DELETE FROM relay_pauses WHERE dispatch_id = ?').run(dispatchId)
}

export function isRelayPausedPty(db: OrchestrationDb, ptyId: string): boolean {
  return db.db.prepare('SELECT 1 FROM relay_pauses WHERE pty_id = ?').get(ptyId) !== undefined
}

/** A wake hold on the same PTY still waits for its home: the relay coming back must not resume it. */
export function hasOpenWakeHoldOnPty(db: OrchestrationDb, ptyId: string): boolean {
  return (
    db.db
      .prepare(
        `SELECT 1 FROM wake_holds WHERE pty_id = ? AND (verdict IS NULL OR verdict = 'superseded')`
      )
      .get(ptyId) !== undefined
  )
}
