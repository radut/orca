import { HostCopyError } from '#shared/host-copy/host-copy-error'
import {
  chatForkSourceErrorData,
  type ChatForkSourceErrorData,
  type ChatForkSourceReason
} from '#shared/ai-vault/fork-transfer/chat-fork-source-reason'
import { AgentConversationCopyError } from '../../native-chat/conversation-adoption/agent-conversation-copy-error'
import { ClaudeForkMessageMissingError } from '../../claude/transcripts/claude-fork-message-missing-error'
import { ChatForkTransferError } from './chat-fork-transfer-ownership'

/** A fork source refused in the host's own words; the reason travels when the refusal crosses RPC. */
export class ChatForkSourceError extends Error {
  constructor(
    message: string,
    readonly reason: ChatForkSourceReason
  ) {
    super(message)
  }
}

/** The RPC refusal: the code every client knows, with the reason newer ones word on their own. */
export class ChatForkSourceUnavailableError extends Error {
  readonly code = 'chat_fork_source_unavailable'
  readonly data: ChatForkSourceErrorData

  constructor(reason: ChatForkSourceReason) {
    super('chat_fork_source_unavailable')
    this.data = chatForkSourceErrorData(reason)
  }
}

const HOST_COPY_REASONS: Record<string, ChatForkSourceReason> = {
  chatCopyNoConversation: 'no-conversation',
  chatCopySaveUnconfirmed: 'save-unconfirmed',
  chatCopyNotOnHost: 'not-on-host',
  chatCopyAfterRewind: 'after-rewind'
}

/** Why a fork's preparation failed, when the failure is one this host knows; null otherwise. */
export function chatForkSourceReasonOf(error: unknown): ChatForkSourceReason | null {
  if (error instanceof ChatForkSourceError) {
    return error.reason
  }
  if (error instanceof ChatForkSourceUnavailableError) {
    return error.data.chatForkSource.reason
  }
  if (error instanceof ChatForkTransferError && error.data) {
    return error.data.chatForkSource.reason
  }
  if (error instanceof ClaudeForkMessageMissingError) {
    return 'message-missing'
  }
  if (error instanceof HostCopyError) {
    return HOST_COPY_REASONS[error.data.hostCopy.code] ?? null
  }
  return error instanceof AgentConversationCopyError ? 'copy-failed' : null
}
