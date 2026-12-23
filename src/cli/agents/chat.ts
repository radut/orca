import type { CommandHandler } from '../dispatch/dispatch'
import {
  getPresentNonBlankStringFlag,
  getPresentStringFlag,
  getRequiredStringFlag
} from '../arguments/flags'
import { printResult } from '../output/command-result-output'
import { RuntimeClientError } from '../runtime/connection/types'
import { normalizeAgentReference } from '../tab-reference/copied-tab-reference'
import { parseOrcaSessionAddress } from '../../shared/agent-session/identity/orca-session-address'
import { readInjectedAgentSessionId } from '../../shared/agent-session/lifecycle/launch/agent-session-caller-env'
import {
  CHAT_HEARTBEAT_MAX_BEATS,
  formatChatHeartbeatInterval,
  parseChatHeartbeatInterval,
  type ChatHeartbeat,
  type ChatHeartbeatList,
  type ChatHeartbeatSetInput,
  type ChatHeartbeatSetResult
} from '../../shared/native-chat/chat-heartbeat/chat-heartbeat-contract'

type ChatRenameResult = { name: string | null; applied: boolean }
type ChatCloseResult = { ok: true }

export const CHAT_HANDLERS: Record<string, CommandHandler> = {
  'chat attach': async ({ flags, client, json }) => {
    if (json) {
      throw new RuntimeClientError(
        'invalid_argument',
        '`orca chat attach` is an interactive terminal client and does not support --json.'
      )
    }
    if (readInjectedAgentSessionId()) {
      throw new RuntimeClientError(
        'invalid_argument',
        '`orca chat attach` is for interactive human terminals and cannot run inside an agent chat.'
      )
    }
    const rawSessionId = getRequiredStringFlag(flags, 'session')
    const { runChatAttachTui } = await import('../chat-attach/chat-attach-tui.js')
    await runChatAttachTui({ client, rawSessionId })
  },
  'chat rename': async ({ flags, client, json }) => {
    const name = getRequiredStringFlag(flags, 'name')
    // An empty --session must not fall back to this chat; the injected id is local-only.
    const rawSessionId =
      getPresentNonBlankStringFlag(flags, 'session') ??
      (client.isRemote ? undefined : readInjectedAgentSessionId())
    if (!rawSessionId) {
      throw new RuntimeClientError(
        'invalid_argument',
        client.isRemote
          ? 'Missing required --session: on a paired host, name the chat by its session id.'
          : 'Missing required --session: this is not running inside a chat, so name the chat by its session id.'
      )
    }
    // Accept copied chat tab IDs and the `orca_session_id:` address `orca agent list` prints.
    const reference = normalizeAgentReference(rawSessionId)
    const sessionId = parseOrcaSessionAddress(reference) ?? reference
    const result = await client
      .call<ChatRenameResult>('agentSession.rename', { sessionId, name })
      .catch((error: unknown) => {
        throw explainChatRefusal(error, sessionId, 'rename')
      })
    if (!result.result.applied) {
      throw new RuntimeClientError('invalid_argument', 'Not renamed: the name has no visible text.')
    }
    printResult(result, json, (value) => `Renamed chat to "${value.name}".`)
  },
  'chat close': async ({ flags, client, json }) => {
    // Never this chat by default: an agent must not close itself by leaving a flag out.
    const sessionId = getRequiredStringFlag(flags, 'session')
    const result = await client
      .call<ChatCloseResult>('agentSession.close', { sessionId })
      .catch((error: unknown) => {
        throw explainChatRefusal(error, sessionId, 'close')
      })
    printResult(result, json, () => `Closed chat ${sessionId}.`)
  },
  'chat heartbeat': async ({ flags, client, json }) => {
    const named = getPresentStringFlag(flags, 'chat')
    // Inside a chat or agent terminal, this one; the injected ids are local-only.
    const chat =
      named ??
      (client.isRemote
        ? undefined
        : (readInjectedAgentSessionId() ?? process.env.ORCA_TERMINAL_HANDLE))
    if (!chat) {
      throw new RuntimeClientError(
        'invalid_argument',
        'Missing required --chat: name the chat by its Orca session ID or the terminal handle its agent runs in.'
      )
    }
    const input = readHeartbeatFlags(flags, chat)
    if (!input) {
      const response = await client.call<ChatHeartbeatList>('chatHeartbeat.list', { chat })
      printResult(response, json, (value) =>
        value.heartbeats[0] ? describeHeartbeat(value.heartbeats[0]) : 'No heartbeat on this chat.'
      )
      return
    }
    // The agent turning off its own heartbeat reports its work done.
    const params = input.off && named === undefined ? { ...input, byAgent: true } : input
    const response = await client.call<ChatHeartbeatSetResult>('chatHeartbeat.set', params)
    printResult(response, json, (value) =>
      value.heartbeat
        ? describeHeartbeat(value.heartbeat)
        : value.stopped
          ? 'Heartbeat stopped.'
          : 'No heartbeat on this chat.'
    )
  }
}

/** The heartbeat the flags ask for; null when none was given, which shows the current one. */
function readHeartbeatFlags(
  flags: Map<string, string | boolean>,
  chat: string
): ChatHeartbeatSetInput | null {
  const every = getPresentStringFlag(flags, 'every')
  const message = getPresentStringFlag(flags, 'message')
  const max = getPresentStringFlag(flags, 'max')
  if (flags.get('off') === true) {
    return { chat, off: true }
  }
  if (every === undefined && message === undefined && max === undefined) {
    return null
  }
  const everyMs = every === undefined ? undefined : parseChatHeartbeatInterval(every)
  if (everyMs === null) {
    throw new RuntimeClientError(
      'invalid_argument',
      '--every takes an interval from 1m to 24h, such as 90s, 10m or 1h.'
    )
  }
  const maxBeats = max === undefined ? undefined : max.toLowerCase() === 'off' ? null : Number(max)
  if (
    typeof maxBeats === 'number' &&
    (!Number.isInteger(maxBeats) || maxBeats < 1 || maxBeats > CHAT_HEARTBEAT_MAX_BEATS)
  ) {
    throw new RuntimeClientError(
      'invalid_argument',
      `--max takes a count from 1 to ${CHAT_HEARTBEAT_MAX_BEATS}, or off.`
    )
  }
  return {
    chat,
    ...(everyMs !== undefined ? { everyMs } : {}),
    ...(message !== undefined ? { message } : {}),
    ...(maxBeats !== undefined ? { maxBeats } : {})
  }
}

function describeHeartbeat(heartbeat: ChatHeartbeat): string {
  const count =
    heartbeat.maxBeats === null
      ? `${heartbeat.beats} sent`
      : `${heartbeat.beats} of ${heartbeat.maxBeats} sent`
  return `Heartbeat on ${heartbeat.orcaSessionId}: "${heartbeat.message}" every ${formatChatHeartbeatInterval(heartbeat.everyMs)} while idle (${count}).`
}

// The host answers with bare wire codes; say what they mean for this command.
function explainChatRefusal(
  error: unknown,
  sessionId: string,
  action: 'rename' | 'close'
): unknown {
  if (!(error instanceof RuntimeClientError)) {
    return error
  }
  if (error.message === 'agent_session_identity_required') {
    return new RuntimeClientError(
      'agent_session_identity_required',
      `No chat with session id ${sessionId} on this host.`
    )
  }
  if (
    error.message === 'structured_agent_session_unsupported' ||
    error.code === 'method_not_found'
  ) {
    return new RuntimeClientError(
      'incompatible_runtime',
      `This Orca host cannot ${action} chats from the CLI. Update Orca on that host, or check that it has chats turned on.`
    )
  }
  return error
}
