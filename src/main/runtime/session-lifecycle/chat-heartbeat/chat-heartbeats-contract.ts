import type {
  ChatHeartbeat,
  ChatHeartbeatSetInput,
  ChatHeartbeatSetResult
} from '../../../../shared/native-chat/chat-heartbeat/chat-heartbeat-contract'
import type { RuntimeHost } from '../../construction/runtime-host-contract'
import type { AgentMail } from '../../orchestration/mailbox/agent-mail-contract'
import type { StructuredChatHost } from '../../session-tabs/chat/structured-chat-host-contract'
import type { TerminalRecords } from '../../terminal/records/terminal-records-contract'

/** Heartbeats that nudge an existing chat or terminal agent each time it has sat idle for an interval. */
export type ChatHeartbeats = {
  listChatHeartbeats(chat?: string): Promise<ChatHeartbeat[]>
  setChatHeartbeat(input: ChatHeartbeatSetInput): Promise<ChatHeartbeatSetResult>
}

export type ChatHeartbeatsDeps = {
  host: RuntimeHost
  records: TerminalRecords
  mail: Pick<AgentMail, 'isAgentSettledForDelivery'>
  chatHost: Pick<StructuredChatHost, 'ensureStructuredAgentSessionHost'>
}
