import { useState } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useTranslate } from '@/i18n/use-translate'
import type { GlobalSettings } from '#shared/settings/global-settings-types'
import type { NativeChatComposerNotice } from '../composer/controls/native-chat-composer-notice'
import type { NativeChatHandOff } from '../pane/actions/use-native-chat-hand-off'

const readAlertPercent = (settings: GlobalSettings | null | undefined): number | null =>
  settings?.notifications?.contextWindowAlertPercent ?? null

/** Past the context-window alert's threshold, offers the chat's hand-off with its own agent. */
export function useNativeChatContextWindowNotice(
  sessionId: string,
  percentage: number | null | undefined,
  handOff: Pick<NativeChatHandOff, 'available' | 'preparing' | 'openSameAgent'>
): NativeChatComposerNotice | null {
  const t = useTranslate()
  const threshold = useAppStoreKey('settings', readAlertPercent)
  const [dismissed, setDismissed] = useState<string | null>(null)
  const past = threshold !== null && percentage != null && percentage >= threshold
  // A reading below the threshold (e.g. after /compact) re-arms the notice, as it does the alert.
  if (!past && dismissed === sessionId) {
    setDismissed(null)
  }
  if (!past || !handOff.available || dismissed === sessionId) {
    return null
  }
  return {
    key: 'context-window',
    kind: 'context',
    text: t(
      'components.native-chat.notices.contextWindowFull',
      'This chat’s context is {{percent}}% full. A new chat can pick up from a summary.',
      { percent: String(Math.round(percentage)) }
    ),
    action: {
      label: t('components.native-chat.notices.continueInNewChat', 'Continue in New Chat'),
      onClick: handOff.openSameAgent,
      disabled: handOff.preparing
    },
    onDismiss: () => setDismissed(sessionId)
  }
}
