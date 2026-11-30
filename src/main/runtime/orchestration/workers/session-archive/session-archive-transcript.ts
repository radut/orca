import { copyFile, lstat, mkdir, realpath } from 'node:fs/promises'
import { copyPath } from '../../../../../shared/copy-path'
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path'
import { encodeClaudeProjectPath } from '../../../../ai-vault/scanners/claude/claude-project-dir-encoding'
import {
  SESSION_ARCHIVE_TRANSCRIPT_DIR,
  type SessionArchiveManifest,
  type SessionArchiveTranscriptFile
} from './session-archive-manifest'

export type TranscriptRoot = SessionArchiveManifest['transcript']['root']

/**
 * The agent's history folders on one host: Claude's `projects` and Codex's `sessions` in the
 * shared stores every account home links to.
 */
export type AgentHistoryRoots = { claudeProjects: string; codexSessions: string }

const SAFE_SESSION_ID = /^[A-Za-z0-9._-]{1,200}$/

export function transcriptRootForAgent(agent: string): TranscriptRoot | null {
  return agent === 'claude' ? 'claude-projects' : agent === 'codex' ? 'codex-sessions' : null
}

/**
 * Copies one session's transcript into `<staging>/transcript`. Allow-list: Claude's `<id>.jsonl`
 * and its `<id>/` sibling folder (subagents, tool results); Codex's one rollout file. Nothing else
 * from an account home (credentials, settings) is ever read.
 */
export async function packTranscript(args: {
  staging: string
  roots: AgentHistoryRoots
  root: TranscriptRoot
  sessionId: string
  transcriptPath: string
}): Promise<SessionArchiveTranscriptFile[]> {
  // Account homes link their history folders to the shared store, so compare real paths.
  const base = await realpath(
    args.root === 'claude-projects' ? args.roots.claudeProjects : args.roots.codexSessions
  )
  const transcriptPath = await realpath(args.transcriptPath)
  const rel = relative(base, transcriptPath)
  if (!SAFE_SESSION_ID.test(args.sessionId) || rel.startsWith('..') || rel === '') {
    throw new Error('The agent transcript is outside its history folder.')
  }
  if (!(await isRegularFile(transcriptPath))) {
    throw new Error('The agent transcript is missing.')
  }
  const out = join(args.staging, SESSION_ARCHIVE_TRANSCRIPT_DIR)
  await mkdir(out, { recursive: true, mode: 0o700 })
  const files: SessionArchiveTranscriptFile[] = []
  const fileName = basename(transcriptPath)
  await copyFile(transcriptPath, join(out, fileName))
  files.push({ archived: fileName, relative: portable(transcriptRelative(args.root, rel)) })
  if (args.root === 'claude-projects') {
    const siblings = join(dirname(transcriptPath), args.sessionId)
    if (await isDirectory(siblings)) {
      // Links are left out: a copy must never carry a pointer out of the history folder.
      await copyPath(siblings, join(out, args.sessionId), { recursive: true, filter: isNotSymlink })
      files.push({ archived: args.sessionId, relative: args.sessionId })
    }
  }
  return files
}

/** Claude keys a session by its cwd bucket, which is re-keyed on restore; Codex is date-keyed. */
function transcriptRelative(root: TranscriptRoot, rel: string): string {
  return root === 'claude-projects' ? rel.split(sep).slice(1).join(sep) : rel
}

/**
 * Puts the transcript where the target host's agent resumes it: Claude under the bucket of the
 * target cwd, Codex at the same date path. Returns the restored transcript file.
 */
export async function restoreTranscript(args: {
  turnDir: string
  roots: AgentHistoryRoots
  transcript: SessionArchiveManifest['transcript']
  targetCwd: string
}): Promise<string> {
  const destination =
    args.transcript.root === 'claude-projects'
      ? join(args.roots.claudeProjects, encodeClaudeProjectPath(args.targetCwd))
      : args.roots.codexSessions
  let restored: string | null = null
  const archivedDir = join(args.turnDir, SESSION_ARCHIVE_TRANSCRIPT_DIR)
  for (const file of args.transcript.files) {
    const source = join(archivedDir, file.archived)
    const target = join(destination, ...file.relative.split('/'))
    if (!isContained(archivedDir, source) || !isContained(destination, target)) {
      throw new Error('The archived transcript names a path outside its folder.')
    }
    await mkdir(dirname(target), { recursive: true, mode: 0o700 })
    if (await isDirectory(source)) {
      await copyPath(source, target, { recursive: true, force: true, filter: isNotSymlink })
    } else {
      await copyFile(source, target)
      restored ??= target
    }
  }
  if (!restored) {
    throw new Error('The session archive holds no transcript file.')
  }
  return restored
}

function isContained(parent: string, child: string): boolean {
  const rel = relative(parent, child)
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel)
}

async function isNotSymlink(source: string): Promise<boolean> {
  return lstat(source).then(
    (info) => !info.isSymbolicLink(),
    () => false
  )
}

function portable(path: string): string {
  return path.split(sep).join('/')
}

async function isRegularFile(path: string): Promise<boolean> {
  return lstat(path).then(
    (info) => info.isFile(),
    () => false
  )
}

async function isDirectory(path: string): Promise<boolean> {
  return lstat(path).then(
    (info) => info.isDirectory(),
    () => false
  )
}
