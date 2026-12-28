import { useMemo, type ReactNode } from 'react'
import {
  NativeChatRoomContext,
  type useNativeChatComposerMentions
} from './native-chat-composer-room'
import { NativeChatBotChatChooserContext } from './native-chat-room-context'
import {
  NativeChatHostSessionScopeContext,
  type HostSessionScope
} from './composer/pickers/native-chat-host-session-lists'
import { NativeChatComposerHostOfflineContext } from './attachments/uploads/native-chat-upload-refusal-copy'

/** What a composer's `@` list and its bot pills read: the room's members and the chat chooser. */
export function NativeChatComposerRoomProvider({
  mentions,
  uploadCtx = null,
  hostScope,
  children
}: {
  mentions: Pick<ReturnType<typeof useNativeChatComposerMentions>, 'roomContext' | 'chooser'>
  uploadCtx?: { hostOffline: boolean; scope?: string } | null
  /** Where the composer's chat lives; its chat and terminal chips look up what they name there. */
  hostScope?: HostSessionScope
  children: ReactNode
}): React.JSX.Element {
  const terminalTabId = hostScope?.terminalTabId
  const structuredWorktreeId = hostScope?.structuredWorktreeId
  const scope = useMemo(
    () => (terminalTabId === undefined ? null : { terminalTabId, structuredWorktreeId }),
    [terminalTabId, structuredWorktreeId]
  )
  return (
    <NativeChatHostSessionScopeContext value={scope}>
      <NativeChatComposerHostOfflineContext value={uploadCtx}>
        <NativeChatRoomContext.Provider value={mentions.roomContext}>
          <NativeChatBotChatChooserContext.Provider value={mentions.chooser}>
            {children}
          </NativeChatBotChatChooserContext.Provider>
        </NativeChatRoomContext.Provider>
      </NativeChatComposerHostOfflineContext>
    </NativeChatHostSessionScopeContext>
  )
}
