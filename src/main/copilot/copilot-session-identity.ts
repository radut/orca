import { extractString } from '../../shared/text/trimmed-string'
import { asRecord } from '../ai-vault/parsing/session-record-fields'

const TRUSTED_FOLDER_RE = /^Folder (.+) has been added to trusted folders\.$/

/** Extract session ID and cwd hints from a Copilot record. `session.start`, `session.resume` and a
 *  `/cwd` change (`session.context_changed`) name the folder the session works in from then on; a
 *  folder-trust notice is only a `trustedFolder` hint for CLIs whose start records no context. */
export function extractCopilotSessionRecordIdentity(record: Record<string, unknown>): {
  sessionId?: string
  cwd?: string
  branch?: string
  startTime?: string
  trustedFolder?: true
} | null {
  const data = asRecord(record.data)
  if (!data) {
    return null
  }
  if (record.type === 'session.start') {
    const context = asRecord(data.context)
    const sessionId = extractString(data.sessionId) ?? undefined
    const startTime = extractString(data.startTime) ?? undefined
    const cwd = copilotContextCwd(context)
    const branch = extractString(context?.branch) ?? undefined
    return { sessionId, cwd, branch, startTime }
  }
  if (record.type === 'session.resume' || record.type === 'session.context_changed') {
    const cwd = copilotContextCwd(record.type === 'session.resume' ? asRecord(data.context) : data)
    return cwd ? { cwd } : null
  }
  if (record.type === 'session.info') {
    const message = extractString(data.message)
    const cwd = message?.match(TRUSTED_FOLDER_RE)?.[1]
    return cwd ? { cwd, trustedFolder: true } : null
  }
  return null
}

function copilotContextCwd(context: Record<string, unknown> | null): string | undefined {
  return (extractString(context?.cwd) ?? extractString(context?.gitRoot)) || undefined
}

// Each folder that is no spelling of the workspace costs a directory probe.
const MAX_COPILOT_SESSION_FOLDERS = 8

/** The distinct folders a Copilot session worked in, newest first: the newest is where it works
 *  now. A trust notice stands in only when no record names a working directory. */
export function createCopilotSessionFolders() {
  const folders: string[] = []
  let trustedFolder: string | null = null
  return {
    observe(identity: ReturnType<typeof extractCopilotSessionRecordIdentity>): void {
      if (!identity?.cwd) {
        return
      }
      if (identity.trustedFolder) {
        trustedFolder ??= identity.cwd
        return
      }
      const seen = folders.indexOf(identity.cwd)
      if (seen !== -1) {
        folders.splice(seen, 1)
      }
      folders.push(identity.cwd)
      if (folders.length > MAX_COPILOT_SESSION_FOLDERS) {
        folders.shift()
      }
    },
    newestFirst(): string[] {
      return folders.length ? folders.toReversed() : trustedFolder ? [trustedFolder] : []
    }
  }
}
