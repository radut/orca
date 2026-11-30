import { homedir } from 'node:os'
import { join } from 'node:path'
import type { OrchestrationDb } from '../../db/orchestration-db'
import { readWorkerResumeSession } from '../../db/dispatch-context/worker-follow-up-lineage'
import {
  getSessionArchiveDispatch,
  recordSessionArchiveDispatch
} from '../../db/session-archive/session-archive-records'
import { parseRecordedWorkerLaunchOptions } from '../../../rpc/methods/orchestration/worker/start/launch/worker-launch-preferences'
import { archiveWorkerTurn } from './session-archive-writer'
import { SESSION_ARCHIVE_DIR_ENV } from './session-archive-store'
import type { AgentHistoryRoots } from './session-archive-transcript'
import { getAppEnvironment } from '../../../../../shared/app-lifecycle/app-environment'
import { splitWorktreeIdForFilesystem } from '../../../../../shared/worktree/id'

// Enough to hand a resumed agent what it had not read yet; older mail is in its transcript.
const UNSENT_MAIL_LIMIT = 20

/** The shared history stores every account home on this host links its folders to. */
export function agentHistoryRoots(env: NodeJS.ProcessEnv = process.env): AgentHistoryRoots {
  const claudeHome = env.CLAUDE_CONFIG_DIR?.trim() || join(homedir(), '.claude')
  const codexHome = env.CODEX_HOME?.trim() || join(homedir(), '.codex')
  return {
    claudeProjects: join(claudeHome, 'projects'),
    codexSessions: join(codexHome, 'sessions')
  }
}

/** Archiving runs on a host with a shared archive root, or for a Dispatch a move placed here. */
export function archivesTurnsHere(db: OrchestrationDb, dispatchId: string): boolean {
  return (
    Boolean(process.env[SESSION_ARCHIVE_DIR_ENV]?.trim()) ||
    getSessionArchiveDispatch(db, dispatchId) !== undefined
  )
}

/** A worker of this host rests at a turn fence: archive the turn. Errors are recorded, never thrown. */
export async function archiveTurnAtFence(
  getDb: () => OrchestrationDb | null,
  dispatchId: string
): Promise<void> {
  const db = getDb()
  if (!db || !archivesTurnsHere(db, dispatchId)) {
    return
  }
  const dispatch = db.getDispatchContextById(dispatchId)
  const worker = db.getWorkerDispatch(dispatchId)
  const session = readWorkerResumeSession(db.getWorkerTerminalResourceByOwner(dispatchId))
  if (!dispatch || !worker?.worktree_id || !session) {
    return
  }
  if (!getSessionArchiveDispatch(db, dispatchId)) {
    recordSessionArchiveDispatch(db, dispatchId, dispatch.task_id, 0)
  }
  // A worktree's id is `<repoId>::<path>`; a folder workspace has no git work to carry.
  const worktreePath = splitWorktreeIdForFilesystem(worker.worktree_id)?.worktreePath
  if (!worktreePath) {
    return
  }
  const options = parseRecordedWorkerLaunchOptions(worker.start_options)
  await archiveWorkerTurn({
    db,
    userDataPath: getAppEnvironment().getPath('userData'),
    roots: agentHistoryRoots(),
    dispatchId,
    worktreePath,
    baseBranch: recordedBaseBranch(worker.start_options),
    launch: {
      agent: session.agent,
      model: options.model ?? null,
      effort: options.effort ?? null,
      accountRef: null
    },
    session,
    unsentMail: readUnsentMail(db, dispatchId)
  })
}

function recordedBaseBranch(raw: string): string | null {
  try {
    const parsed: unknown = JSON.parse(raw)
    const base =
      parsed && typeof parsed === 'object' && 'baseBranch' in parsed ? parsed.baseBranch : null
    return typeof base === 'string' && base !== '' ? base : null
  } catch {
    return null
  }
}

function readUnsentMail(db: OrchestrationDb, dispatchId: string) {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the SELECT names exactly these three columns.
  const rows = db.db
    .prepare(
      `SELECT id, subject, body FROM messages
        WHERE to_handle = ? AND read = 0 ORDER BY sequence LIMIT ?`
    )
    .all(`dispatch:${dispatchId}`, UNSENT_MAIL_LIMIT) as {
    id: string
    subject: string | null
    body: string | null
  }[]
  return rows.map((row) => ({ id: row.id, subject: row.subject ?? '', body: row.body ?? '' }))
}
