import { DEFAULT_CONTEXT_WINDOW_ALERT_PERCENT } from './context-window-alert'
import type { NotificationSettings } from './notification-settings-types'

export function getDefaultNotificationSettings(): NotificationSettings {
  return {
    enabled: true,
    agentTaskComplete: true,
    agentNeedsInput: true,
    terminalBell: false,
    suppressWhenFocused: true,
    customSoundId: 'system',
    customSoundPath: null,
    customSoundVolume: 100,
    mutedNotificationSourceIds: [],
    notifyHiddenWorkspaces: false,
    dockUnreadBadge: false,
    contextWindowAlertPercent: DEFAULT_CONTEXT_WINDOW_ALERT_PERCENT
  }
}
