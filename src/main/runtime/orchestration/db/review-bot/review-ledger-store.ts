import * as z from 'zod'
import type { OrchestrationDb } from '../orchestration-db'
import { lazyZodSchema } from '../../../../../shared/schema/lazy-zod-schema'
import type { OpenFixRound } from '../../../../../shared/review-bot/review-loop-guard'

/** The review bot's ledger on the coordinator: which workspaces it watches, where each stands, and
 *  every review it has seen (the dedupe key is workspace + head + base + reviewed tree). */
export const REVIEW_LEDGER_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS review_bot_workspaces (
  worktree_id     TEXT PRIMARY KEY,
  -- The host that owns the worktree; 'local' for this coordinator.
  environment_id  TEXT NOT NULL,
  dispatch_id     TEXT,
  opted_in        INTEGER NOT NULL DEFAULT 0,
  reviewers       TEXT NOT NULL DEFAULT '["claude","codex"]',
  state           TEXT NOT NULL DEFAULT 'idle',
  waiting_reason  TEXT,
  last_head       TEXT,
  last_tree       TEXT,
  last_base       TEXT,
  last_run_id     TEXT,
  rounds          INTEGER NOT NULL DEFAULT 0,
  open_round      TEXT,
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS review_bot_runs (
  run_key         TEXT PRIMARY KEY,
  worktree_id     TEXT NOT NULL,
  run_id          TEXT,
  trigger         TEXT NOT NULL,
  head            TEXT NOT NULL,
  tree            TEXT,
  base            TEXT,
  state           TEXT NOT NULL,
  finding_count   INTEGER NOT NULL DEFAULT 0,
  fingerprints    TEXT NOT NULL DEFAULT '[]',
  triaged         INTEGER NOT NULL DEFAULT 0,
  received_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_review_bot_runs_worktree ON review_bot_runs(worktree_id, received_at);
-- The paired host a review report was imported from; a report filed on this Orca has no row.
CREATE TABLE IF NOT EXISTS review_bot_report_origins (
  message_id      TEXT PRIMARY KEY,
  environment_id  TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS review_bot_meta (
  key             TEXT PRIMARY KEY,
  value           TEXT NOT NULL
);
`

export const REVIEW_WORKSPACE_STATES = ['idle', 'reviewing', 'fixing', 'waiting_owner'] as const
export type ReviewWorkspaceState = (typeof REVIEW_WORKSPACE_STATES)[number]

const OpenRoundSchema = lazyZodSchema(() =>
  z.object({
    addressed: z.array(z.string()),
    treeBefore: z.string(),
    headBefore: z.string()
  })
)

const WorkspaceRowSchema = lazyZodSchema(() =>
  z.object({
    worktree_id: z.string(),
    environment_id: z.string(),
    dispatch_id: z.string().nullable(),
    opted_in: z.number(),
    reviewers: z.string(),
    state: z.enum(REVIEW_WORKSPACE_STATES).catch('idle'),
    waiting_reason: z.string().nullable(),
    last_head: z.string().nullable(),
    last_tree: z.string().nullable(),
    last_base: z.string().nullable(),
    last_run_id: z.string().nullable(),
    rounds: z.number(),
    open_round: z.string().nullable(),
    updated_at: z.string()
  })
)

export type ReviewWorkspace = {
  worktreeId: string
  environmentId: string
  dispatchId: string | null
  optedIn: boolean
  reviewers: string[]
  state: ReviewWorkspaceState
  waitingReason: string | null
  lastHead: string | null
  lastTree: string | null
  lastBase: string | null
  lastRunId: string | null
  rounds: number
  openRound: OpenFixRound | null
  updatedAt: string
}

function parseJson<T>(text: string | null, schema: z.ZodType<T>, fallback: T): T {
  if (!text) {
    return fallback
  }
  try {
    const parsed = schema.safeParse(JSON.parse(text))
    return parsed.success ? parsed.data : fallback
  } catch {
    return fallback
  }
}

function toWorkspace(raw: unknown): ReviewWorkspace | null {
  const row = WorkspaceRowSchema.safeParse(raw)
  if (!row.success) {
    return null
  }
  const r = row.data
  return {
    worktreeId: r.worktree_id,
    environmentId: r.environment_id,
    dispatchId: r.dispatch_id,
    optedIn: r.opted_in === 1,
    reviewers: parseJson(r.reviewers, z.array(z.string()), ['claude', 'codex']),
    state: r.state,
    waitingReason: r.waiting_reason,
    lastHead: r.last_head,
    lastTree: r.last_tree,
    lastBase: r.last_base,
    lastRunId: r.last_run_id,
    rounds: r.rounds,
    openRound: parseJson<OpenFixRound | null>(r.open_round, OpenRoundSchema, null),
    updatedAt: r.updated_at
  }
}

export function getReviewWorkspace(
  db: OrchestrationDb,
  worktreeId: string
): ReviewWorkspace | null {
  return toWorkspace(
    db.db.prepare('SELECT * FROM review_bot_workspaces WHERE worktree_id = ?').get(worktreeId)
  )
}

export function listReviewWorkspaces(db: OrchestrationDb): ReviewWorkspace[] {
  return db.db
    .prepare('SELECT * FROM review_bot_workspaces ORDER BY updated_at DESC')
    .all()
    .flatMap((row) => {
      const workspace = toWorkspace(row)
      return workspace ? [workspace] : []
    })
}

/** Makes the row when the workspace is new; keeps its state otherwise. */
export function ensureReviewWorkspace(
  db: OrchestrationDb,
  input: { worktreeId: string; environmentId: string; dispatchId?: string | null }
): ReviewWorkspace {
  db.db
    .prepare(
      `INSERT INTO review_bot_workspaces (worktree_id, environment_id, dispatch_id) VALUES (?, ?, ?)
       ON CONFLICT(worktree_id) DO UPDATE SET environment_id = excluded.environment_id,
         dispatch_id = COALESCE(excluded.dispatch_id, review_bot_workspaces.dispatch_id)`
    )
    .run(input.worktreeId, input.environmentId, input.dispatchId ?? null)
  const made = getReviewWorkspace(db, input.worktreeId)
  if (!made) {
    throw new Error(`The review ledger could not record workspace ${input.worktreeId}.`)
  }
  return made
}

export type ReviewWorkspacePatch = Partial<{
  optedIn: boolean
  reviewers: string[]
  state: ReviewWorkspaceState
  waitingReason: string | null
  lastHead: string | null
  lastTree: string | null
  lastBase: string | null
  lastRunId: string | null
  rounds: number
  openRound: OpenFixRound | null
  dispatchId: string | null
}>

const PATCH_COLUMNS: Record<keyof ReviewWorkspacePatch, string> = {
  optedIn: 'opted_in',
  reviewers: 'reviewers',
  state: 'state',
  waitingReason: 'waiting_reason',
  lastHead: 'last_head',
  lastTree: 'last_tree',
  lastBase: 'last_base',
  lastRunId: 'last_run_id',
  rounds: 'rounds',
  openRound: 'open_round',
  dispatchId: 'dispatch_id'
}

function columnValue(key: keyof ReviewWorkspacePatch, value: unknown): string | number | null {
  if (value === null || value === undefined) {
    return null
  }
  if (key === 'optedIn') {
    return value === true ? 1 : 0
  }
  if (key === 'reviewers' || key === 'openRound') {
    return JSON.stringify(value)
  }
  return typeof value === 'number' ? value : String(value)
}

export function updateReviewWorkspace(
  db: OrchestrationDb,
  worktreeId: string,
  patch: ReviewWorkspacePatch
): ReviewWorkspace | null {
  const keys = Object.keys(patch).filter((key): key is keyof ReviewWorkspacePatch =>
    Object.hasOwn(PATCH_COLUMNS, key)
  )
  if (keys.length > 0) {
    const sets = keys.map((key) => `${PATCH_COLUMNS[key]} = ?`).join(', ')
    db.db
      .prepare(
        `UPDATE review_bot_workspaces SET ${sets}, updated_at = datetime('now') WHERE worktree_id = ?`
      )
      .run(...keys.map((key) => columnValue(key, patch[key])), worktreeId)
  }
  return getReviewWorkspace(db, worktreeId)
}

export function readReviewMeta(db: OrchestrationDb, key: string): string | null {
  const row = db.db.prepare('SELECT value FROM review_bot_meta WHERE key = ?').get(key)
  return typeof row?.value === 'string' ? row.value : null
}

export function writeReviewMeta(db: OrchestrationDb, key: string, value: string): void {
  db.db
    .prepare(
      `INSERT INTO review_bot_meta (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`
    )
    .run(key, value)
}

/** Called by the import of a paired host's mail: which host a report came in from. */
export function recordReviewReportOrigin(
  db: OrchestrationDb,
  messageId: string,
  environmentId: string
): void {
  db.db
    .prepare(
      'INSERT OR IGNORE INTO review_bot_report_origins (message_id, environment_id) VALUES (?, ?)'
    )
    .run(messageId, environmentId)
}

/** The host a report was imported from; null for one filed on this Orca. */
export function reviewReportOrigin(db: OrchestrationDb, messageId: string): string | null {
  const row = db.db
    .prepare('SELECT environment_id FROM review_bot_report_origins WHERE message_id = ?')
    .get(messageId)
  return typeof row?.environment_id === 'string' ? row.environment_id : null
}
