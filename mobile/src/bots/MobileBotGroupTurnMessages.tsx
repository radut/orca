import type { ComponentProps } from 'react'
import type { RpcClient } from '../transport/rpc/rpc-client-contract'
import { MobileNativeChatMessage } from '../session/native-chat/transcript/messages/MobileNativeChatMessage'
import { MobileFolderCodeBlockRunScope } from '../components/markdown/blocks/mobile-code-block-run'

type Message = ComponentProps<typeof MobileNativeChatMessage>['message']

/** A member's turn messages; its shell blocks run in its own folder on the room's host. */
export function MobileBotGroupTurnMessages(props: {
  messages: readonly Message[]
  fontScale: number
  working: boolean
  client: RpcClient
  worktreeId: string | null
}) {
  return (
    <MobileFolderCodeBlockRunScope client={props.client} worktreeId={props.worktreeId}>
      {props.messages.map((message) => (
        <MobileNativeChatMessage
          key={message.id}
          message={message}
          fontScale={props.fontScale}
          activeTurnIsWorking={props.working}
          mayStillGrow={props.working}
          withoutMeta
        />
      ))}
    </MobileFolderCodeBlockRunScope>
  )
}
