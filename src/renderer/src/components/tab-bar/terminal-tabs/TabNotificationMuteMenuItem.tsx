import { BellMinus, BellRing } from 'lucide-react'
import { ContextMenuItem } from '@/components/ui/context-menu'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStoreEntry } from '@/store/use-app-store-keys'
import { appStoreActions } from '@/store/actions'

/** Per-tab notification mute toggle; mounted only while the menu is open. */
export function TabNotificationMuteMenuItem({ tabId }: { tabId: string }): React.JSX.Element {
  const t = useTranslate()
  const muted = useAppStoreEntry('notificationsMutedByTabId', tabId, (value) => value === true)
  return (
    <ContextMenuItem onSelect={() => appStoreActions.toggleTabNotificationsMuted(tabId)}>
      {muted ? (
        <BellRing className="size-3.5 shrink-0" />
      ) : (
        <BellMinus className="size-3.5 shrink-0" />
      )}
      {muted
        ? t(
            'auto.components.sidebar.WorktreeContextMenu.unmuteNotifications',
            'Unmute Notifications'
          )
        : t('auto.components.sidebar.WorktreeContextMenu.muteNotifications', 'Mute Notifications')}
    </ContextMenuItem>
  )
}
