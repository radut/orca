import { join } from 'node:path'
import { getAgentSessionAttachmentStore } from '../../../native-chat/agent-session-attachments/agent-session-attachment-store-registry'
import {
  createStructuredAgentSessionLogger,
  neverThrowingStructuredAgentSessionLogger,
  type StructuredAgentSessionLogger
} from '../../../native-chat/agent-session-wire/host/structured-agent-session-logger'
import type { ClaudeSession } from '../claude-structured-session-state'
import { claudeTakesFlagSettings } from '../launch/claude-structured-options'

/** Claude's Bash sandbox denies several paths per working folder, so hundreds stop every command. */
const MAX_WORKING_FOLDERS = 32

type GrantSession = Pick<
  ClaudeSession,
  'attachmentGrant' | 'addedDirectories' | 'cliFlag' | 'flagSettingsControl'
> & {
  connection: Pick<ClaudeSession['connection'], 'applyFlagSettings' | 'closed'>
}

/** Claude's allow rule for an absolute folder; it writes `C:\x` as `/c/x`. */
function readRule(folder: string): string {
  const path =
    process.platform === 'win32'
      ? folder
          .replaceAll('\\', '/')
          .replace(/^([a-z]):/i, (_, drive: string) => `/${drive.toLowerCase()}`)
      : folder
  return `Read(/${path}/**)`
}

/** Each write replaces the one before, so it carries every upload folder and `/add-dir` folder. */
async function writeClaudeFolderPermissions(
  session: GrantSession,
  uploads: ReadonlySet<string>,
  timeoutMs: number | undefined
): Promise<void> {
  const store = getAgentSessionAttachmentStore()
  const folders = store ? [...uploads].map((uploadId) => join(store.rootDir, uploadId)) : []
  await session.connection.applyFlagSettings(
    {
      permissions: {
        additionalDirectories: [
          ...(session.addedDirectories ?? []),
          ...folders.slice(0, MAX_WORKING_FOLDERS)
        ],
        allow: folders.map(readRule)
      }
    },
    { timeoutMs }
  )
}

function grantLogger(logger: StructuredAgentSessionLogger | undefined) {
  return neverThrowingStructuredAgentSessionLogger(logger ?? createStructuredAgentSessionLogger())
}

/** Before an input goes to Claude, lets it read every upload folder this chat claims and work in the
 *  newest, never the store root: in dontAsk mode Claude refuses any other file without asking Orca. */
export function grantClaudeAttachmentFolders(
  session: GrantSession,
  input: {
    sessionId: string
    timeoutMs?: number
    logger?: StructuredAgentSessionLogger
  }
): Promise<unknown> {
  const store = getAgentSessionAttachmentStore()
  if (!store) {
    return Promise.resolve()
  }
  const next = (session.attachmentGrant ?? Promise.resolve(null)).then(async (granted) => {
    let claimed = granted
    try {
      claimed = new Set(await store.claimedUploads(input.sessionId))
      const added = [...claimed].some((uploadId) => !granted?.has(uploadId))
      if (added && (await claudeTakesFlagSettings(session)) && !session.connection.closed) {
        await writeClaudeFolderPermissions(session, claimed, input.timeoutMs)
      }
    } catch (error) {
      grantLogger(input.logger).warn('granting Claude the chat attachments failed', {
        scope: 'claude-attachment-grant',
        sessionId: input.sessionId,
        error
      })
    }
    // A refused write counts as sent, so only a new upload tries again.
    return claimed
  })
  session.attachmentGrant = next
  return next
}

/** Gives the running Claude `/add-dir` folders now; false when it can't take them live. */
export function grantClaudeAddedDirectories(
  session: GrantSession,
  input: {
    sessionId: string
    directories: readonly string[]
    timeoutMs?: number
    logger?: StructuredAgentSessionLogger
  }
): Promise<boolean> {
  let applied = false
  const next = (session.attachmentGrant ?? Promise.resolve(null)).then(async (granted) => {
    try {
      if ((await claudeTakesFlagSettings(session)) && !session.connection.closed) {
        session.addedDirectories = [...input.directories]
        await writeClaudeFolderPermissions(session, granted ?? new Set(), input.timeoutMs)
        applied = true
      }
    } catch (error) {
      grantLogger(input.logger).warn('giving Claude an added folder failed', {
        scope: 'claude-attachment-grant',
        sessionId: input.sessionId,
        error
      })
    }
    return granted
  })
  session.attachmentGrant = next
  return next.then(() => applied)
}
