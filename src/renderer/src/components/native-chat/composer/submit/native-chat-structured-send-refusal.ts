import { translate } from '@/i18n/i18n'
import type { AgentType } from '../../../../../../shared/agent-status/contracts/agent-status-types'
import { structuredAgentSessionCommandChangesConversation } from '../../../../../../shared/agent-session/view/structured-agent-session-composer'
import type { NativeChatComposerImageAttachment } from '../../../../store/native-chat/attachments/native-chat-image-attachment'
import { nativeChatAttachImagesAgainReason } from '../../attachments/chips/native-chat-image-reattach'

/** Why a structured chat refuses this send before it is admitted, or null when it may go. */
export function nativeChatStructuredSendRefusal(args: {
  agent: AgentType
  text: string
  isHostCommand: boolean
  attachments: readonly NativeChatComposerImageAttachment[]
  sendBlockedReason: string | undefined
}): string | null {
  const { agent, text, isHostCommand, attachments, sendBlockedReason } = args
  // Blocked hosts cannot take turns/conversation commands; option commands only configure later turns.
  if (
    sendBlockedReason !== undefined &&
    (!isHostCommand || structuredAgentSessionCommandChangesConversation(text, agent))
  ) {
    return sendBlockedReason
  }
  // A command picked while images await re-attaching would send them without a file.
  const attachAgain = nativeChatAttachImagesAgainReason(attachments)
  if (attachAgain) {
    return attachAgain
  }
  if (attachments.length > 0 && isHostCommand) {
    return translate(
      'components.native-chat.composer.commandAttachmentsUnsupported',
      'Remove attachments before using a chat-session command.'
    )
  }
  return null
}
