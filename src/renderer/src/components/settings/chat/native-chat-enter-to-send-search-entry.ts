import { translate } from '@/i18n/i18n'
import { getScreenSubmitShortcutLabel } from '@/lib/keyboard/screen-submit-shortcut'

export function getNativeChatEnterToSendSearchEntry() {
  return {
    targetSectionId: 'chat-enter-to-send',
    title: translate('components.settings.nativeChat.enterToSendTitle', 'Send messages with Enter'),
    description: translate(
      'components.settings.nativeChat.enterToSendCopy',
      'When off, Enter inserts a newline and {{shortcut}} sends. Shift+Enter always inserts a newline.',
      { shortcut: getScreenSubmitShortcutLabel() }
    )
  }
}
