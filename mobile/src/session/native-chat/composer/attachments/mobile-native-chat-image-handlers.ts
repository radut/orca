import type { MobileNativeChatComposerProps } from '../mobile-native-chat-composer-props'
import type { MobileComposerImageSource } from './use-mobile-native-chat-image-upload'

/** The composer's pick and paste handlers, offered only when the chat's agent takes images. */
export function nativeChatImageHandlers(
  acceptsImages: boolean,
  attachImage: (source: MobileComposerImageSource) => Promise<void>
): Pick<MobileNativeChatComposerProps, 'onAttachImages' | 'onPasteImages'> {
  if (!acceptsImages) {
    return { onAttachImages: undefined, onPasteImages: undefined }
  }
  return {
    onAttachImages: (pick) => void attachImage(pick),
    onPasteImages: (paste) => void attachImage(paste)
  }
}
