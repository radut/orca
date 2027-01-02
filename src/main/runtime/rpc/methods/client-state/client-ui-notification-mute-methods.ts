import {
  UiSetTabNotificationMuted,
  UiSetWorkspaceNotificationMuted
} from '../../../../../shared/rpc-contract/client-ui/client-ui-notification-mute-params'
import { defineMethod } from '../../core'
import { uiForCaller } from './client-ui-for-caller'

/** Only a mute is kept; unmuting drops the key. */
function withMuted(
  current: Readonly<Record<string, boolean>> | undefined,
  key: string,
  muted: boolean
): Record<string, boolean> {
  const next = { ...current }
  if (muted) {
    next[key] = true
  } else {
    delete next[key]
  }
  return next
}

export const CLIENT_UI_NOTIFICATION_MUTE_METHODS = [
  defineMethod({
    name: 'ui.setWorkspaceNotificationMuted',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'paired-desktop', teammate: 'refused' },
    params: UiSetWorkspaceNotificationMuted,
    handler: ({ worktreeId, muted }, context) => {
      const current = context.runtime.parts.commands.getUIState().notificationsMutedByWorktree
      const notificationsMutedByWorktree = withMuted(current, worktreeId, muted)
      return {
        ui: uiForCaller(
          context.runtime.parts.commands.updateUIState({ notificationsMutedByWorktree }),
          context
        )
      }
    }
  }),
  defineMethod({
    name: 'ui.setTabNotificationMuted',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'paired-desktop', teammate: 'refused' },
    params: UiSetTabNotificationMuted,
    handler: ({ tabId, muted }, context) => {
      const current = context.runtime.parts.commands.getUIState().notificationsMutedByTabId
      const notificationsMutedByTabId = withMuted(current, tabId, muted)
      return {
        ui: uiForCaller(
          context.runtime.parts.commands.updateUIState({ notificationsMutedByTabId }),
          context
        )
      }
    }
  })
]
