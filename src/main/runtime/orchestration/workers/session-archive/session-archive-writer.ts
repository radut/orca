import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { OrchestrationDb } from '../../db/orchestration-db'
import {
  claimNextArchiveTurn,
  getSessionArchiveDispatch,
  noteArchiveTurnPacked
} from '../../db/session-archive/session-archive-records'
import type { WorkerResumeSession } from '../../db/dispatch-context/worker-follow-up-lineage'
import { findClaudeSessionFile } from '../../../../native-chat/transcript-discovery/session-file-resolver-claude-probe'
import { packWorktreeRepo } from './session-archive-git'
import {
  SESSION_ARCHIVE_MANIFEST_FILE,
  SESSION_ARCHIVE_MANIFEST_VERSION,
  type SessionArchiveManifest
} from './session-archive-manifest'
import {
  abandonTurn,
  beginTurn,
  checksumTurnFiles,
  commitTurn,
  dispatchArchiveDir,
  openSessionArchiveRoot
} from './session-archive-store'
import {
  packTranscript,
  transcriptRootForAgent,
  type AgentHistoryRoots
} from './session-archive-transcript'

export type WorkerTurnArchiveInput = {
  db: OrchestrationDb
  userDataPath: string
  roots: AgentHistoryRoots
  dispatchId: string
  worktreePath: string
  baseBranch: string | null
  launch: SessionArchiveManifest['launch']
  session: WorkerResumeSession
  unsentMail: SessionArchiveManifest['unsentMail']
}

export type WorkerTurnArchiveResult =
  | { archived: true; dir: string; manifest: SessionArchiveManifest }
  | {
      archived: false
      reason: 'not_tracked' | 'fenced' | 'unsupported_agent' | 'failed'
      error?: string
    }

// One pack per Dispatch at a time: a turn that ends while the last is still packing waits for it.
const inFlight = new Map<string, Promise<WorkerTurnArchiveResult>>()

/** Archives the turn that just ended. Never throws: a failed pack is recorded and the worker goes on. */
export function archiveWorkerTurn(input: WorkerTurnArchiveInput): Promise<WorkerTurnArchiveResult> {
  const previous = inFlight.get(input.dispatchId) ?? Promise.resolve(null)
  const next = previous.then(() => packTurn(input))
  inFlight.set(input.dispatchId, next)
  void next.finally(() => {
    if (inFlight.get(input.dispatchId) === next) {
      inFlight.delete(input.dispatchId)
    }
  })
  return next
}

async function packTurn(input: WorkerTurnArchiveInput): Promise<WorkerTurnArchiveResult> {
  const record = getSessionArchiveDispatch(input.db, input.dispatchId)
  if (!record) {
    return { archived: false, reason: 'not_tracked' }
  }
  const root = transcriptRootForAgent(input.session.agent)
  if (!root) {
    return { archived: false, reason: 'unsupported_agent' }
  }
  const turn = claimNextArchiveTurn(input.db, input.dispatchId)
  if (turn === null) {
    return { archived: false, reason: 'fenced' }
  }
  const archiveRoot = await openSessionArchiveRoot(input.userDataPath)
  const dispatchDir = dispatchArchiveDir(archiveRoot, record.task_id, input.dispatchId)
  const staging = await beginTurn(dispatchDir)
  try {
    const providerSession = input.session.providerSession
    const transcriptPath = await locateTranscript(input, root)
    const repo = await packWorktreeRepo(input.worktreePath, staging, input.baseBranch)
    const transcriptFiles = await packTranscript({
      staging,
      roots: input.roots,
      root,
      sessionId: providerSession.id,
      transcriptPath
    })
    const files = await checksumTurnFiles(staging)
    const manifest: SessionArchiveManifest = {
      version: SESSION_ARCHIVE_MANIFEST_VERSION,
      rootId: archiveRoot.rootId,
      taskId: record.task_id,
      dispatchId: input.dispatchId,
      generation: record.generation,
      turn,
      packedAt: new Date().toISOString(),
      launch: input.launch,
      providerSessionId: providerSession.id,
      cwd: providerSession.cwd ?? input.worktreePath,
      repo,
      transcript: { root, files: transcriptFiles },
      unsentMail: input.unsentMail,
      files
    }
    // The manifest goes in last: a turn without one is never read.
    await writeFile(join(staging, SESSION_ARCHIVE_MANIFEST_FILE), JSON.stringify(manifest), {
      mode: 0o600
    })
    const dir = await commitTurn(dispatchDir, staging, turn)
    noteArchiveTurnPacked(input.db, input.dispatchId, null)
    return { archived: true, dir, manifest }
  } catch (error) {
    await abandonTurn(staging).catch(() => undefined)
    const message = error instanceof Error ? error.message : String(error)
    noteArchiveTurnPacked(input.db, input.dispatchId, message)
    console.warn('[orchestration] archiving a worker turn failed', input.dispatchId, message)
    return { archived: false, reason: 'failed', error: message }
  }
}

async function locateTranscript(
  input: WorkerTurnArchiveInput,
  root: SessionArchiveManifest['transcript']['root']
): Promise<string> {
  const { providerSession } = input.session
  if (providerSession.transcriptPath) {
    return providerSession.transcriptPath
  }
  const found =
    root === 'claude-projects'
      ? await findClaudeSessionFile(input.roots.claudeProjects, providerSession.id, {
          cwd: providerSession.cwd ?? input.worktreePath
        })
      : null
  if (!found) {
    throw new Error('The agent reported no transcript for this session.')
  }
  return found
}
