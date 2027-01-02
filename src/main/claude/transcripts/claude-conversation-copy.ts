import { realpath } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { isWslUncPath } from '#shared/file-access/wsl-paths'
import {
  requireLegacyAgentSessionAccountHome,
  type AgentSessionAccountHome
} from '../../../shared/agent-session/lifecycle/accounts/agent-session-account-home'
import { getClaudeProfileRouter } from '../../claude-accounts/profiles/routing/claude-profile-installed-router'
import {
  AgentConversationCopyError,
  AgentConversationNotCopiedError
} from '../../native-chat/conversation-adoption/agent-conversation-copy-error'
import type { StructuredAgentSessionAdapter } from '../../native-chat/agent-session-wire/providers/structured-agent-session-adapter'
import type { StructuredAgentSessionConversationCopyInput } from '../../native-chat/agent-session-wire/providers/structured-agent-session-conversation-copy-input'
import { resolveSessionFilePath } from '../../native-chat/session-file-resolver'
import { isAgentSessionPreSpawnError } from '../../native-chat/agent-session-wire/providers/structured-agent-session-adapter-errors'
import {
  claudeLaunchAccountHome,
  claudeLaunchPinTarget,
  followsDesktopClaudeSelection
} from '../structured/launch/claude-launch-account'
import { claudeLastLaunchedHome } from '../structured/launch/claude-structured-launch-home'
import { materializeClaudeConversationTranscript } from './claude-rewind-transcript'
import type { ClaudeForkCheckpoint } from './claude-conversation-fork-boundary'
import { encodeClaudeProjectPath } from '../../ai-vault/scanners/claude/claude-project-dir-encoding'
import { AGENT_SESSION_FORK_COPY_TIMEOUT_MS } from '#shared/agent-session/lifecycle/operations/agent-session-fork-create-timeout'

// Claude names a longer path's bucket with a hash Orca cannot reproduce.
const CLAUDE_PLAIN_BUCKET_NAME_MAX_LENGTH = 200

/** Claude resumes a chat only from its working folder's bucket, so a copy for another worktree goes there. */
export async function claudeDestinationBucket(
  destinationCwd: string | undefined
): Promise<string | null> {
  if (destinationCwd === undefined) {
    return null
  }
  const bucket = encodeClaudeProjectPath(await claudeProjectCwd(destinationCwd))
  if (bucket.length > CLAUDE_PLAIN_BUCKET_NAME_MAX_LENGTH) {
    throw new AgentConversationCopyError(
      'Claude cannot copy this chat into a worktree with such a long path. Use a shorter worktree path, then try again.'
    )
  }
  return bucket
}

// Claude files a chat under realpath(cwd); a folder workspace keeps the path it was added by, maybe a symlink.
async function claudeProjectCwd(cwd: string): Promise<string> {
  // Skip WSL UNC paths (ungated 9P touch) and a distro's Linux path, which Windows cannot resolve.
  if (isWslUncPath(cwd) || (process.platform === 'win32' && cwd.startsWith('/'))) {
    return cwd
  }
  return realpath(cwd).catch(() => cwd)
}

/** The saved transcript a fork checkpoint names, searched in the preferred homes, then the chat's own account home. */
export async function resolveClaudeForkSource(input: {
  checkpoint: ClaudeForkCheckpoint | undefined
  accountHome: AgentSessionAccountHome
  preferredHomes?: readonly string[]
  signal: AbortSignal
}): Promise<{
  sourcePath: string
  sourceSessionId: string
  checkpoint: ClaudeForkCheckpoint
} | null> {
  const { checkpoint, signal } = input
  const sourceSessionId =
    checkpoint?.beforeMessage?.sessionId ??
    checkpoint?.rootMessage?.sessionId ??
    checkpoint?.throughMessage?.sessionId
  if (!checkpoint || !sourceSessionId) {
    return null
  }
  const router = getClaudeProfileRouter()
  const homes = new Set([
    ...(input.preferredHomes ?? []),
    requireLegacyAgentSessionAccountHome(input.accountHome).path,
    ...(router ? [...router.accountHomes(), router.systemDefaultHome()] : [])
  ])
  for (const home of homes) {
    signal.throwIfAborted()
    const sourcePath = await resolveSessionFilePath(
      'claude',
      sourceSessionId,
      { claudeProjectsDir: join(home, 'projects'), strictErrors: true },
      signal
    )
    if (sourcePath) {
      return { sourcePath, sourceSessionId, checkpoint }
    }
  }
  return null
}

export async function copyClaudeConversation(
  input: StructuredAgentSessionConversationCopyInput,
  launchEnv: Record<string, string>
): ReturnType<NonNullable<StructuredAgentSessionAdapter['copyConversation']>> {
  const unavailable = () =>
    new AgentConversationNotCopiedError(
      'Claude could not find the saved context for this response. Open the source chat and try again.',
      'savedConversationMissing'
    )
  const signal = AbortSignal.any([
    AbortSignal.timeout(AGENT_SESSION_FORK_COPY_TIMEOUT_MS),
    ...(input.signal ? [input.signal] : [])
  ])
  const recordHome = requireLegacyAgentSessionAccountHome(input.accountHome).path
  const destinationBucket = await claudeDestinationBucket(input.destinationCwd)
  const router = getClaudeProfileRouter()
  // A branch is a new chat: write its fork where its launch will look.
  let destinationHome: string
  let pinnedManaged = false
  try {
    // A fork launches in its source chat's workspace, under that workspace's pin.
    const pinTarget = claudeLaunchPinTarget(router, input.identity.workspaceId)
    const route = await claudeLaunchAccountHome(
      router,
      launchEnv,
      recordHome,
      await followsDesktopClaudeSelection(launchEnv),
      pinTarget
    )
    destinationHome = route.home
    // System default may lack its folder; only a pinned managed account's folder was checked.
    pinnedManaged = Boolean(pinTarget.probedPin) && !route.pinnedSystemDefault
  } catch (error) {
    // A pin that cannot run must say why rather than fail as a generic copy error.
    throw isAgentSessionPreSpawnError(error) ? new AgentConversationCopyError(error.message) : error
  }
  const lastLaunchedHome = input.record && claudeLastLaunchedHome(input.record)
  const source = await resolveClaudeForkSource({
    checkpoint: input.checkpoint,
    accountHome: input.accountHome,
    preferredHomes: [destinationHome, ...(lastLaunchedHome ? [lastLaunchedHome] : [])],
    signal
  })
  if (!source) {
    throw unavailable()
  }
  return (
    (await materializeClaudeConversationTranscript({
      ...source,
      destinationDirectory: join(
        destinationHome,
        'projects',
        destinationBucket ?? basename(dirname(source.sourcePath))
      ),
      // The pin's folder was checked; an account removed since must not get it back.
      ...(pinnedManaged ? { existingRoot: destinationHome } : {}),
      ...(input.destinationCwd !== undefined ? { rewriteCwd: input.destinationCwd } : {}),
      title: input.title,
      signal
    })) ?? Promise.reject(unavailable())
  )
}
