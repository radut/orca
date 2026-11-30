import type { OrchestrationDb } from '../orchestration-db'
import type {
  HostJob,
  HostJobState
} from '../../../../../shared/orchestration/hosts/host-job-contract'

/** Command jobs this coordinator placed; a request key makes a retried start find its job. */
export const HOST_JOB_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS host_jobs (
  job_id            TEXT PRIMARY KEY,
  request_key       TEXT UNIQUE,
  environment_id    TEXT NOT NULL,
  peer_fingerprint  TEXT,
  -- The pairing generation the job was placed under; every call there is fenced to it.
  pairing_revision  INTEGER,
  host_name         TEXT NOT NULL,
  worktree          TEXT NOT NULL,
  command           TEXT NOT NULL,
  terminal          TEXT,
  state             TEXT NOT NULL
    CHECK(state IN ('starting', 'running', 'exited', 'failed', 'lost')),
  exit_code         INTEGER,
  error             TEXT,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ended_at          TEXT
);
CREATE INDEX IF NOT EXISTS idx_host_jobs_active ON host_jobs(environment_id)
  WHERE state IN ('starting', 'running');
`

const STATES: readonly HostJobState[] = ['starting', 'running', 'exited', 'failed', 'lost']

function text(row: Record<string, unknown>, key: string): string | null {
  const value = row[key]
  return typeof value === 'string' ? value : null
}

export type StoredHostJob = HostJob & {
  peerFingerprint: string | null
  pairingRevision: number | null
}

function fromRow(row: Record<string, unknown> | undefined): StoredHostJob | null {
  if (!row) {
    return null
  }
  const exit = row.exit_code
  return {
    jobId: text(row, 'job_id') ?? '',
    environmentId: text(row, 'environment_id') ?? '',
    peerFingerprint: text(row, 'peer_fingerprint'),
    pairingRevision: typeof row.pairing_revision === 'number' ? row.pairing_revision : null,
    hostName: text(row, 'host_name') ?? '',
    worktree: text(row, 'worktree') ?? '',
    command: text(row, 'command') ?? '',
    terminal: text(row, 'terminal'),
    state: STATES.find((s) => s === row.state) ?? 'failed',
    exitCode: typeof exit === 'number' ? exit : null,
    error: text(row, 'error'),
    createdAt: text(row, 'created_at') ?? '',
    endedAt: text(row, 'ended_at')
  }
}

export function getHostJob(db: OrchestrationDb, jobId: string): StoredHostJob | null {
  return fromRow(db.db.prepare('SELECT * FROM host_jobs WHERE job_id = ?').get(jobId))
}

export function findHostJobByRequest(
  db: OrchestrationDb,
  requestKey: string
): StoredHostJob | null {
  return fromRow(db.db.prepare('SELECT * FROM host_jobs WHERE request_key = ?').get(requestKey))
}

export function listHostJobs(db: OrchestrationDb, limit: number): StoredHostJob[] {
  return db.db
    .prepare('SELECT * FROM host_jobs ORDER BY created_at DESC LIMIT ?')
    .all(limit)
    .flatMap((row) => fromRow(row) ?? [])
}

/** The job a request already started, or this new one recorded as starting. */
export function claimHostJob(
  db: OrchestrationDb,
  requestKey: string,
  job: Omit<StoredHostJob, 'state' | 'terminal' | 'exitCode' | 'error' | 'createdAt' | 'endedAt'>
): { job: StoredHostJob; created: boolean } {
  // Synchronous statements with no await between them: nothing else writes in between.
  const existing = findHostJobByRequest(db, requestKey)
  if (existing) {
    return { job: existing, created: false }
  }
  db.db
    .prepare(
      `INSERT INTO host_jobs (job_id, request_key, environment_id, peer_fingerprint, host_name,
         worktree, command, state) VALUES (?, ?, ?, ?, ?, ?, ?, 'starting')`
    )
    .run(
      job.jobId,
      requestKey,
      job.environmentId,
      job.peerFingerprint,
      job.pairingRevision,
      job.hostName,
      job.worktree,
      job.command
    )
  return { job: getHostJob(db, job.jobId)!, created: true }
}

/** Moves a job on; a settled job (exited, failed, lost) never changes again. */
export function updateHostJob(
  db: OrchestrationDb,
  jobId: string,
  change: { state: HostJobState; terminal?: string; exitCode?: number | null; error?: string }
): void {
  const ends = change.state !== 'starting' && change.state !== 'running'
  db.db
    .prepare(
      `UPDATE host_jobs SET state = ?, terminal = COALESCE(?, terminal),
         exit_code = COALESCE(?, exit_code),
         error = COALESCE(?, CASE WHEN ? THEN NULL ELSE error END),
         ended_at = CASE WHEN ? THEN strftime('%Y-%m-%dT%H:%M:%fZ', 'now') ELSE ended_at END
       WHERE job_id = ? AND state IN ('starting', 'running')`
    )
    .run(
      change.state,
      change.terminal ?? null,
      change.exitCode ?? null,
      change.error ?? null,
      change.state === 'running' ? 1 : 0,
      ends ? 1 : 0,
      jobId
    )
}

/** Jobs not yet settled, oldest first: the ones a restart must reconcile. */
export function listOpenHostJobs(db: OrchestrationDb): StoredHostJob[] {
  return db.db
    .prepare(`SELECT * FROM host_jobs WHERE state IN ('starting', 'running') ORDER BY created_at`)
    .all()
    .flatMap((row) => fromRow(row) ?? [])
}

/** Why the last try to reach the job's host failed; the job keeps its state and is retried. */
export function noteHostJobError(db: OrchestrationDb, jobId: string, error: string): void {
  db.db
    .prepare(`UPDATE host_jobs SET error = ? WHERE job_id = ? AND state IN ('starting', 'running')`)
    .run(error, jobId)
}
