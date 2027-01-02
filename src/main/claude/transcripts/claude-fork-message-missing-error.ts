import { AgentConversationCopyError } from '../../native-chat/conversation-adoption/agent-conversation-copy-error'

/** The cut's entry is not in the saved chat, so no copy can end there. */
export class ClaudeForkMessageMissingError extends AgentConversationCopyError {
  constructor() {
    super(
      'Claude could not find this message in the saved chat. Open the chat again and try again.'
    )
  }
}
