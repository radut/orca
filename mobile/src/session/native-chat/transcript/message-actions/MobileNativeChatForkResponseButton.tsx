import { useContext, useSyncExternalStore } from 'react'
import { ActivityIndicator, Pressable } from 'react-native'
import type { NativeChatMessage } from '../../../../../../src/shared/native-chat/native-chat-types'
import { MobileForkIcon } from '../../../../components/icons/MobileForkIcon'
import { pressedStyle } from '../../../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../../../theme/themed-styles'
import { useMobileColors } from '../../../../theme/use-mobile-color-scheme'
import { useMobileTranslation } from '../../../../i18n/use-mobile-translation'
import { MobileNativeChatForkContext } from '../../history/use-mobile-native-chat-fork'
import type { MobileNativeChatForkOffer } from '../../history/mobile-native-chat-fork-contract'

const BUTTON_SIZE = 24
const NO_SUBSCRIBE = () => () => {}

/** Fork, first under a finished reply; the row's fixed 24 pt boxes fit any phone, and ⋯ lists it too. */
export function MobileNativeChatForkResponseButton({
  message
}: {
  message: NativeChatMessage
}): React.JSX.Element | null {
  const styles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  const t = useMobileTranslation()
  const fork = useContext(MobileNativeChatForkContext)
  const offer = useSyncExternalStore(
    fork?.subscribe ?? NO_SUBSCRIBE,
    (): MobileNativeChatForkOffer => fork?.offerFor(message) ?? 'hidden'
  )
  if (!fork || (offer !== 'available' && offer !== 'disabled' && offer !== 'forking')) {
    return null
  }
  // Disabled while the host is still asked, or while a fork from this chat opens; its own row spins.
  const forking = offer === 'forking'
  const disabled = offer !== 'available'
  return (
    <Pressable
      style={({ pressed }) => [styles.button, pressed && pressedStyle]}
      hitSlop={10}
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
          size={16}
          color={colors.textMuted}
          style={disabled ? styles.disabled : null}
        />
      )}
    </Pressable>
  )
}

const stylesSheet = themedStyleSheet(() => ({
  button: {
    width: BUTTON_SIZE,
    height: BUTTON_SIZE,
    alignItems: 'center',
    justifyContent: 'center'
  },
  disabled: { opacity: 0.4 }
}))
