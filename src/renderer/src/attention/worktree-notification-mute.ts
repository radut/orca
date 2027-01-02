import type { AppState } from '@/store/types'

/** The user's per-worktree "Mute Notifications" choice. Unlike sidebar-filter muting, this
 *  silences only interruptions (banner, sound, push, tray dot); unread state still updates. */
export function isWorktreeNotificationDeliveryMuted(
  state: Pick<AppState, 'notificationsMutedByWorktree'>,
  workspaceId: string
): boolean {
  return state.notificationsMutedByWorktree?.[workspaceId] === true
}

/** The user's per-tab "Mute Notifications" choice, with the same delivery-only semantics. */
export function isTabNotificationDeliveryMuted(
  state: Pick<AppState, 'notificationsMutedByTabId'>,
  tabId: string | null | undefined
): boolean {
  return Boolean(tabId && state.notificationsMutedByTabId?.[tabId] === true)
}
