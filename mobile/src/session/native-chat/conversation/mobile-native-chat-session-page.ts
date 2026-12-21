import type { NativeChatTranscriptPage } from '../../../../../src/shared/native-chat/transcript/streaming/native-chat-transcript-frames'

type NativeChatSessionPage = Pick<NativeChatTranscriptPage, 'messages'> &
  Partial<Pick<NativeChatTranscriptPage, 'hasMore' | 'beforeOffset'>>

// Accepted legacy-union replies may be absent, null, an error or still pending; only a message window is a page.
export function readNativeChatSessionPage(
  payload: unknown
): NativeChatSessionPage | 'pending' | null {
  if (payload === null || typeof payload !== 'object') {
    return null
  }
  // A pending page holds no history yet; it neither recovers the read nor fails it.
  if ('pending' in payload && payload.pending === true) {
    return 'pending'
  }
  if ('error' in payload || !('messages' in payload) || !Array.isArray(payload.messages)) {
    return null
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: main cast this payload unread; messages was checked above.
  return payload as NativeChatSessionPage
}
