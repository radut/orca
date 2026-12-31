import { useMemo } from 'react'
import { Pressable } from 'react-native'
import { Square, Volume2 } from 'lucide-react-native'
import { mobileMarkdownSpokenText } from '../../../../components/markdown/parsing/mobile-markdown-spoken-text'
import { useMobileTranslation } from '../../../../i18n/use-mobile-translation'
import { useReadAloudEngine } from '../../../../platform/read-aloud/read-aloud'
import {
  toggleReadAloud,
  useReadAloudSpeaking
} from '../../../../platform/read-aloud/read-aloud-turn'
import {
  chatActionButton,
  chatActionIcon
} from '../../../../components/code-presentation/MobileSourceCopyButton'
import { pressedStyle } from '../../../../theme/mobile-theme'
import { useMobileColors } from '../../../../theme/use-mobile-color-scheme'

/** Reads a reply aloud with the phone's voice; tapped again, or on another reply, it stops. */
export function MobileNativeChatReadAloudButton({
  messageId,
  markdown
}: {
  messageId: string
  markdown: string
}): React.JSX.Element | null {
  const colors = useMobileColors()
  const t = useMobileTranslation()
  const engine = useReadAloudEngine()
  const speaking = useReadAloudSpeaking(messageId)
  // Parsed only where the phone can speak, so chats without a voice never pay for it.
  const spokenText = useMemo(
    () => (engine.available ? mobileMarkdownSpokenText(markdown) : ''),
    [engine.available, markdown]
  )
  // A reply that is only code has nothing to speak; Stop stays while it plays.
  if (!engine.available || (!speaking && !spokenText)) {
    return null
  }
  const Icon = speaking ? Square : Volume2
  return (
    <Pressable
      style={({ pressed }) => [chatActionButton, pressed && pressedStyle]}
      accessibilityRole="button"
      accessibilityLabel={
        speaking
          ? t('chat.message.stopReadingAloud', 'Stop reading aloud')
          : t('chat.message.readAloud', 'Read aloud')
      }
      accessibilityState={{ selected: speaking }}
      onPress={() => {
        toggleReadAloud(engine, messageId, speaking ? '' : spokenText)
      }}
    >
      <Icon {...chatActionIcon} color={speaking ? colors.textPrimary : colors.textMuted} />
    </Pressable>
  )
}
