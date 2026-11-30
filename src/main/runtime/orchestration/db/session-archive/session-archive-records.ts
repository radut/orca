import type { OrchestrationDb } from '../orchestration-db'

export type SessionArchiveDispatchState = 'active' | 'sealed' | 'superseded'

export type SessionArchiveDispatchRow = {
  dispatch_id: string
  task_id: string
  generation: number
  turn: number
  state: SessionArchiveDispatchState
  last_packed_at: string | null
  last_error: string | null
  updated_at: string
}

export function getSessionArchiveDispatch(
  db: OrchestrationDb,
  dispatchId: string
): SessionArchiveDispatchRow | undefined {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: SELECT * over this table returns exactly its row shape.
  return db.db
    .prepare('SELECT * FROM session_archive_dispatches WHERE dispatch_id = ?')
    .get(dispatchId) as SessionArchiveDispatchRow | undefined
}

/** Records the generation a worker host runs a Dispatch under; a later, higher one never goes back. */
export function recordSessionArchiveDispatch(
  db: OrchestrationDb,
  dispatchId: string,
  taskId: string,
  generation: number
): void {
  db.db
    .prepare(
      `INSERT INTO session_archive_dispatches (dispatch_id, task_id, generation)
       VALUES (?, ?, ?)
       ON CONFLICT(dispatch_id) DO UPDATE SET
         generation = MAX(generation, excluded.generation), updated_at = datetime('now')`
    )
    .run(dispatchId, taskId, generation)
}

/** The next turn number to archive, claimed only while the Dispatch is still active here. */
export function claimNextArchiveTurn(db: OrchestrationDb, dispatchId: string): number | null {
  const claimed: unknown = db.db
    .prepare(
      `UPDATE session_archive_dispatches SET turn = turn + 1, updated_at = datetime('now')
        WHERE dispatch_id = ? AND state = 'active' RETURNING turn`
    )
    .get(dispatchId)
  return integerColumn(claimed, 'turn')
}

export function noteArchiveTurnPacked(
  db: OrchestrationDb,
  dispatchId: string,
  error: string | null
): void {
  db.db
    .prepare(
      `UPDATE session_archive_dispatches
          SET last_packed_at = CASE WHEN ? IS NULL THEN datetime('now') ELSE last_packed_at END,
              last_error = ?, updated_at = datetime('now')
        WHERE dispatch_id = ?`
    )
    .run(error, error, dispatchId)
}

/**
 * Moves a Dispatch out of `active` (sealed for a move, or superseded by the home's re-placement).
 * Refuses a generation older than the one recorded: a late call from a stale home view applies nothing.
 */
export function fenceSessionArchiveDispatch(
  db: OrchestrationDb,
  dispatchId: string,
  state: Exclude<SessionArchiveDispatchState, 'active'>,
  generation: number
): boolean {
  const result = db.db
    .prepare(
      `UPDATE session_archive_dispatches
          SET state = ?, generation = ?, updated_at = datetime('now')
        WHERE dispatch_id = ? AND generation <= ? AND state != 'superseded'`
    )
    // The accepted generation is kept, so a later call from an older view applies nothing.
    .run(state, generation, dispatchId, generation)
  return result.changes > 0
}

/** True when the home has moved this Dispatch's Task on: the copy here must not resume. */
export function isSessionArchiveDispatchFenced(db: OrchestrationDb, dispatchId: string): boolean {
  const row = getSessionArchiveDispatch(db, dispatchId)
  return row !== undefined && row.state !== 'active'
}

export type TaskMoveState = 'idle' | 'moving' | 'resuming' | 'failed'

export type TaskMoveGenerationRow = {
  task_id: string
  generation: number
  current_dispatch_id: string | null
  state: TaskMoveState
  auto_attempts: number
  next_attempt_at: number | null
  last_error: string | null
  updated_at: string
}

export function getTaskMoveGeneration(
  db: OrchestrationDb,
  taskId: string
): TaskMoveGenerationRow | undefined {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: SELECT * over this table returns exactly its row shape.
  return db.db.prepare('SELECT * FROM task_move_generations WHERE task_id = ?').get(taskId) as
    | TaskMoveGenerationRow
    | undefined
}

/**
 * Compare-and-set: begins a move or resume of `fromDispatchId` while nothing else is moving the
 * Task. The caller checks, in the same transaction, that it is the Task's live attempt. Returns the
 * new generation, or null when another move or resume holds the Task.
 */
export function beginTaskMove(
  db: OrchestrationDb,
  taskId: string,
  fromDispatchId: string,
  state: Extract<TaskMoveState, 'moving' | 'resuming'>
): number | null {
  db.db
    .prepare(
      `INSERT INTO task_move_generations (task_id, generation, current_dispatch_id)
       VALUES (?, 0, ?) ON CONFLICT(task_id) DO NOTHING`
    )
    .run(taskId, fromDispatchId)
  const claimed: unknown = db.db
    .prepare(
      `UPDATE task_move_generations
          SET generation = generation + 1, state = ?, last_error = NULL, current_dispatch_id = ?,
              auto_attempts = auto_attempts + CASE WHEN ? = 'resuming' THEN 1 ELSE 0 END,
              updated_at = datetime('now')
        WHERE task_id = ? AND state IN ('idle', 'failed')
        RETURNING generation`
    )
    .get(state, fromDispatchId, state, taskId)
  return integerColumn(claimed, 'generation')
}

/** The move landed: the new attempt is the Task's current one. */
export function finishTaskMove(
  db: OrchestrationDb,
  taskId: string,
  generation: number,
  toDispatchId: string
): void {
  db.db
    .prepare(
      `UPDATE task_move_generations
          SET current_dispatch_id = ?, state = 'idle', next_attempt_at = NULL,
              updated_at = datetime('now')
        WHERE task_id = ? AND generation = ? AND state IN ('moving', 'resuming')`
    )
    .run(toDispatchId, taskId, generation)
}

/** The move failed before a new attempt started: the old one stays current, retried at `retryAt`. */
export function failTaskMove(
  db: OrchestrationDb,
  taskId: string,
  generation: number,
  error: string,
  retryAt: number | null
): void {
  db.db
    .prepare(
      `UPDATE task_move_generations
          SET state = 'failed', last_error = ?, next_attempt_at = ?, updated_at = datetime('now')
        WHERE task_id = ? AND generation = ? AND state IN ('moving', 'resuming')`
    )
    .run(error, retryAt, taskId, generation)
}

function integerColumn(row: unknown, column: string): number | null {
  if (typeof row !== 'object' || row === null || !(column in row)) {
    return null
  }
  const value: unknown = Reflect.get(row, column)
  return typeof value === 'number' && Number.isSafeInteger(value) ? value : null
}

/** A move or resume holds the Task and carries this attempt off its host. */
export function isTaskMovingFrom(db: OrchestrationDb, dispatchId: string): boolean {
  return (
    db.db
      .prepare(
        `SELECT 1 FROM task_move_generations
          WHERE current_dispatch_id = ? AND state IN ('moving', 'resuming')`
      )
      .get(dispatchId) !== undefined
  )
}
