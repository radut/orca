import type { ReactNode } from 'react'
import type { NativeChatMessage } from '../../../../../src/shared/native-chat/native-chat-types'
import { MobileNativeChatMedia } from '../cards/mobile-native-chat-cards-context'
import type { MobileNativeChatVisualSource } from './mobile-native-chat-visual-read'
import {
  MobileNativeChatFollowUpSendContext,
  useMobileNativeChatFollowUpSend
} from '../transcript/follow-up/mobile-native-chat-follow-up-send'

/** The chat's visuals and cards, with the send a press inside one may use for the user's follow-up. */
export function MobileNativeChatVisualScope({
  source,
  messages,
  chat,
  sessionId,
  children
}: {
  source: MobileNativeChatVisualSource | null
  messages: readonly NativeChatMessage[]
  chat: Parameters<typeof useMobileNativeChatFollowUpSend>[0]
  sessionId: string | null
  children: ReactNode
}): React.JSX.Element {
  const followUp = useMobileNativeChatFollowUpSend(chat, sessionId)
  return (
    <MobileNativeChatMedia source={source} messages={messages}>
      <MobileNativeChatFollowUpSendContext value={followUp}>
        {children}
      </MobileNativeChatFollowUpSendContext>
    </MobileNativeChatMedia>
  )
}
