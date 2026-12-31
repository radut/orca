/** Why a host refused a chat fork's source. Rides in `error.data` beside the code
 *  `chat_fork_source_unavailable`, so a client that predates it keeps its generic text. */
export const CHAT_FORK_SOURCE_REASONS = [
  'transcript-missing',
  'message-missing',
  'cut-unsupported',
  'copy-failed',
  'no-conversation',
  'save-unconfirmed',
  'not-on-host',
  'after-rewind',
  'chat-moved',
  'not-own-chat',
  'agent-unsupported',
  'cli-start-unavailable',
  'import-missing'
] as const

export type ChatForkSourceReason = (typeof CHAT_FORK_SOURCE_REASONS)[number]

export type ChatForkSourceErrorData = { chatForkSource: { reason: ChatForkSourceReason } }

export function chatForkSourceErrorData(reason: ChatForkSourceReason): ChatForkSourceErrorData {
  return { chatForkSource: { reason } }
}

/** The reason on a refused fork's `error.data`; null from older hosts and unknown reasons. */
export function chatForkSourceReason(data: unknown): ChatForkSourceReason | null {
  const source =
    typeof data === 'object' && data !== null && 'chatForkSource' in data
      ? data.chatForkSource
      : null
  const reason =
    typeof source === 'object' && source !== null && 'reason' in source ? source.reason : null
  return CHAT_FORK_SOURCE_REASONS.find((known) => known === reason) ?? null
}
