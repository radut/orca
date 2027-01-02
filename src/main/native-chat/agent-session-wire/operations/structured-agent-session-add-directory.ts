// `/add-dir <path>`: the execution host resolves the typed folder, keeps it on the chat's record so
// every later start passes it as `--add-dir`, and gives a running agent it now where it can.

import { randomUUID } from 'node:crypto'
import { stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import {
  AGENT_SESSION_ADDED_DIRECTORIES_MAX,
  type AgentSessionAddDirectoryResult
} from '#shared/agent-session/options/protocol/agent-session-add-directory'
import { AGENT_SESSION_TURN_NOTICE_PRESENTATION } from '#shared/agent-session/journal/agent-session-turn-notice'
import { agentSessionPinnedLaunchDirectory } from '../../../runtime/agent-session/records/agent-session-record-launch-directory'
import type { StructuredAgentSessionHost } from '../host/structured-agent-session-host'
import { writeStructuredAgentSessionOrcaNote } from '../structured-agent-session-orca-note'

function refused(error: string): AgentSessionAddDirectoryResult {
  return { status: 'refused', error }
}

/** The typed text as one path: an optional pair of quotes, `~` for home, relative to the chat's folder. */
function typedDirectory(typed: string, chatFolder: string): string | null {
  const trimmed = typed.trim()
  const text = /^(["'])(.*)\1$/s.exec(trimmed)?.[2] ?? trimmed
  // A path never reaches a shell, and one shaped like a flag never reaches argv.
  if (!text || text.startsWith('-') || text.includes('\0')) {
    return null
  }
  if (text === '~') {
    return homedir()
  }
  return /^~[\\/]/.test(text) ? join(homedir(), text.slice(2)) : resolve(chatFolder, text)
}

async function directoryProblem(directory: string): Promise<string | null> {
  try {
    return (await stat(directory)).isDirectory() ? null : `${directory} is not a folder.`
  } catch {
    return `No folder found at ${directory}.`
  }
}

export async function addStructuredAgentSessionDirectory(
  host: Pick<StructuredAgentSessionHost, 'deps' | 'conversation'>,
  sessionId: string,
  typed: string
): Promise<AgentSessionAddDirectoryResult> {
  const { store, agents, resolveWorkspacePath } = host.deps
  const saved = store.getRecord(sessionId)
  const adapter = saved && agents.registration(saved.provider)?.adapter
  if (!saved || !adapter?.addDirectories) {
    return refused('This chat can’t add folders.')
  }
  const chatFolder =
    agentSessionPinnedLaunchDirectory(saved) ??
    (await resolveWorkspacePath?.(saved.location.workspaceId))
  if (!chatFolder) {
    return refused('This chat’s folder is unknown, so the path was not added.')
  }
  const directory = typedDirectory(typed, chatFolder)
  if (!directory) {
    return refused('Type a folder path after /add-dir. A path can’t start with “-”.')
  }
  const problem = await directoryProblem(directory)
  if (problem) {
    return refused(problem)
  }
  const kept = saved.addedDirectories ?? []
  if (kept.includes(directory)) {
    return { status: 'unchanged', directory }
  }
  if (kept.length >= AGENT_SESSION_ADDED_DIRECTORIES_MAX) {
    return refused(`This chat already has ${AGENT_SESSION_ADDED_DIRECTORIES_MAX} added folders.`)
  }
  const record = await store.updateRecord(sessionId, { kind: 'add-directory', directory })
  const directories = record.addedDirectories ?? []
  if (!directories.includes(directory)) {
    return refused(`This chat already has ${AGENT_SESSION_ADDED_DIRECTORIES_MAX} added folders.`)
  }
  const applied = await adapter.addDirectories(sessionId, directories)
  const text =
    applied === 'later'
      ? `Added folder ${directory}. The agent can use it once this chat restarts.`
      : `Added folder ${directory}.`
  await writeStructuredAgentSessionOrcaNote(host, sessionId, `add-directory:${randomUUID()}`, {
    kind: 'status',
    text,
    tone: 'notice',
    presentation: AGENT_SESSION_TURN_NOTICE_PRESENTATION
  }).catch((error: unknown) => {
    host.deps.logger.warn('writing the added-folder note failed', {
      scope: 'agent-session-add-directory',
      sessionId,
      error
    })
  })
  return { status: 'added', directory, live: applied !== 'later' }
}
