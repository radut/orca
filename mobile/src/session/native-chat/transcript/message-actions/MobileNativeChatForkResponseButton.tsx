import { useContext, useSyncExternalStore } from 'react'
import { ActivityIndicator, Pressable } from 'react-native'
import type { NativeChatMessage } from '../../../../../../src/shared/native-chat/native-chat-types'
import { MobileForkIcon } from '../../../../components/icons/MobileForkIcon'
import {
  chatActionButton,
  chatActionIcon,
  chatActionStart
} from '../../../../components/code-presentation/MobileSourceCopyButton'
import { pressedStyle } from '../../../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../../../theme/themed-styles'
import { useMobileColors } from '../../../../theme/use-mobile-color-scheme'
import { useMobileTranslation } from '../../../../i18n/use-mobile-translation'
import {
  MobileNativeChatForkContext,
  type MobileNativeChatForkContextValue
} from '../../history/use-mobile-native-chat-fork'
import type { MobileNativeChatForkOffer } from '../../history/mobile-native-chat-fork-contract'

const NO_SUBSCRIBE = () => () => {}

export type ForkResponseOffer = {
  fork: MobileNativeChatForkContextValue
  disabled: boolean
  /** A fork from this reply is opening; its row spins. */
  forking: boolean
}

/** The fork this reply offers, or null when its row shows no fork action. */
export function useForkResponseOffer(message: NativeChatMessage): ForkResponseOffer | null {
  const fork = useContext(MobileNativeChatForkContext)
  const offer = useSyncExternalStore(
    fork?.subscribe ?? NO_SUBSCRIBE,
    (): MobileNativeChatForkOffer => fork?.offerFor(message) ?? 'hidden'
  )
  if (!fork || (offer !== 'available' && offer !== 'disabled' && offer !== 'forking')) {
    return null
  }
  // Disabled while the host is still asked, or while a fork from this chat opens; its own row spins.
  return { fork, disabled: offer !== 'available', forking: offer === 'forking' }
}

/** Fork, first under a finished reply, on the same chat-action slot as copy; ⋯ lists it too. */
export function MobileNativeChatForkResponseButton({
  message,
  offer
}: {
  message: NativeChatMessage
  offer: ForkResponseOffer
}): React.JSX.Element {
  const styles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  const t = useMobileTranslation()
  const { fork, disabled, forking } = offer
  return (
    <Pressable
      style={({ pressed }) => [chatActionButton, chatActionStart, pressed && pressedStyle]}
      accessibilityRole="button"
      accessibilityLabel={
        forking
          ? t('chat.message.forking', 'Forking this chat…')
          : t('chat.message.forkFromResponse', 'Fork from this response')
      }
      accessibilityState={{ disabled, busy: forking }}
      disabled={disabled}
      onPress={() => fork.openSheet(message)}
    >
      {forking ? (
        <ActivityIndicator size="small" color={colors.textMuted} />
      ) : (
        <MobileForkIcon
          {...chatActionIcon}
          color={colors.textMuted}
          style={disabled ? styles.disabled : null}
        />
      )}
    </Pressable>
  )
}

const stylesSheet = themedStyleSheet(() => ({
  disabled: { opacity: 0.4 }
}))
