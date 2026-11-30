import type { OrchestrationDb } from '../orchestration-db'

/** Work a remote home owns that this host froze after it woke, until that home says go or superseded.
 *  Kept on disk: an Orca restart must not leave a frozen agent with nobody to release it. Created with
 *  the tables on open, so no version step is needed. */
export const WAKE_HOLD_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS wake_holds (
  dispatch_id      TEXT PRIMARY KEY,
  terminal_handle  TEXT NOT NULL,
  woke_at          TEXT NOT NULL,
  last_generation  INTEGER
);
`

export type WakeHold = {
  dispatchId: string
  terminalHandle: string
  wokeAt: string
  lastGeneration: number | null
}

type WakeHoldRow = {
  dispatch_id: string
  terminal_handle: string
  woke_at: string
  last_generation: number | null
}

const toHold = (row: WakeHoldRow): WakeHold => ({
  dispatchId: row.dispatch_id,
  terminalHandle: row.terminal_handle,
  wokeAt: row.woke_at,
  lastGeneration: row.last_generation
})

/** Running work of Runs a remote home coordinates here, with the terminal its agent runs in. */
export function listFreezableDispatches(
  db: OrchestrationDb
): { dispatchId: string; terminalHandle: string }[] {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the select names exactly these two columns.
  const rows = db.db
    .prepare(
      `SELECT dc.id AS dispatch_id, dc.assignee_handle AS terminal_handle
         FROM dispatch_contexts dc
         INNER JOIN peer_runs pr ON pr.run_id = dc.run_id AND pr.state = 'open'
        WHERE dc.status IN ('pending', 'dispatched') AND dc.assignee_handle IS NOT NULL`
    )
    .all() as { dispatch_id: string; terminal_handle: string }[]
  return rows.map((row) => ({ dispatchId: row.dispatch_id, terminalHandle: row.terminal_handle }))
}

export function listWakeHolds(db: OrchestrationDb): WakeHold[] {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: SELECT * over this table returns its row shape.
  const rows = db.db.prepare('SELECT * FROM wake_holds ORDER BY rowid').all() as WakeHoldRow[]
  return rows.map(toHold)
}

export function readWakeHold(db: OrchestrationDb, dispatchId: string): WakeHold | null {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: SELECT * over this table returns its row shape.
  const row = db.db.prepare('SELECT * FROM wake_holds WHERE dispatch_id = ?').get(dispatchId) as
    | WakeHoldRow
    | undefined
  return row ? toHold(row) : null
}

/** A second wake while held keeps the first: the work has been frozen since then. */
export function addWakeHold(db: OrchestrationDb, hold: Omit<WakeHold, 'lastGeneration'>): void {
  db.db
    .prepare(
      `INSERT OR IGNORE INTO wake_holds (dispatch_id, terminal_handle, woke_at) VALUES (?, ?, ?)`
    )
    .run(hold.dispatchId, hold.terminalHandle, hold.wokeAt)
}

/** Records an answer's generation once its effect is done; an equal one may repeat a failed attempt. */
export function noteWakeAnswerGeneration(
  db: OrchestrationDb,
  dispatchId: string,
  generation: number
): void {
  db.db
    .prepare(
      `UPDATE wake_holds SET last_generation = ?
        WHERE dispatch_id = ? AND (last_generation IS NULL OR last_generation < ?)`
    )
    .run(generation, dispatchId, generation)
}

export function removeWakeHold(db: OrchestrationDb, dispatchId: string): void {
  db.db.prepare('DELETE FROM wake_holds WHERE dispatch_id = ?').run(dispatchId)
}

/** Holds whose work settled: nothing is left to release. */
export function pruneSettledWakeHolds(db: OrchestrationDb): void {
  db.db.exec(
    `DELETE FROM wake_holds WHERE dispatch_id NOT IN (
       SELECT id FROM dispatch_contexts WHERE status IN ('pending', 'dispatched'))`
  )
}

/** Holds of work in Runs the given home coordinates here: one home never sees another's. */
export function listWakeHoldsForHome(db: OrchestrationDb, homeFingerprint: string): WakeHold[] {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: wh.* over this table returns its row shape.
  const rows = db.db
    .prepare(
      `SELECT wh.* FROM wake_holds wh
         INNER JOIN dispatch_contexts dc ON dc.id = wh.dispatch_id
         INNER JOIN peer_runs pr ON pr.run_id = dc.run_id
        WHERE pr.peer_fingerprint = ?
        ORDER BY wh.rowid`
    )
    .all(homeFingerprint) as WakeHoldRow[]
  return rows.map(toHold)
}
