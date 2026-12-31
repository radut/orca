// What a paired client reads and may write of this host's settings.

import type * as z from 'zod'
import { isBotsEnabled } from '../../../../shared/bots-switch'
import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'
import { normalizeGlobalWindowsRuntimeDefault } from '../../../../shared/execution-host/project-runtime-preference'
import { hostNativeChatDefaults } from '../../../../shared/native-chat/settings/native-chat-providers'
import { mergeWorkspaceCleanupRulesInput } from '../../../../shared/workspace-cleanup/workspace-cleanup-policy'
import { legacyLaunchTextUpdates } from '../../../../shared/agent-launch/choices/agent-launch-permission-updates'
import { getDefaultNotificationSettings } from '../../../../shared/notifications/notification-settings-defaults'
import type { NotificationSettings } from '../../../../shared/notifications/notification-settings-types'
import {
  applyHostChatNamingUpdate,
  projectHostChatNamingSettings
} from '../../../../shared/settings/host-chat-naming-settings'
import type { RuntimeClientSettings } from '#shared/rpc-contract/client-ui/client-settings-rpc-results'
import type { SettingsUpdate } from '../../../../shared/rpc-contract/client-ui/client-settings-params'
import { mergeNativeChatAppearanceUpdate } from '../../../../shared/settings/host-chat-preferences'
import { hostTerminalPreferencePatch } from '../../../../shared/settings/host-terminal-preferences'

/** Which Orca cloud services this host registered; hosts that predate them register none. */
export type RuntimeSharingServicePresence = {
  artifacts(): boolean
  skills(): boolean
}

export function projectRuntimeClientSettingsDefaults(
  settings: Parameters<typeof hostNativeChatDefaults>[0] &
    Partial<
      Pick<
        GlobalSettings,
        'localWindowsRuntimeDefault' | 'botsEnabled' | 'sourceControlAi' | 'commitMessageAi'
      >
    >,
  isHeadless: boolean
): Pick<
  RuntimeClientSettings,
  'nativeChatDefaults' | 'localWindowsRuntimeDefault' | 'botsEnabled' | 'chatNaming'
> {
  return {
    botsEnabled: isBotsEnabled(settings),
    nativeChatDefaults: hostNativeChatDefaults(settings, isHeadless),
    localWindowsRuntimeDefault: normalizeGlobalWindowsRuntimeDefault(
      settings.localWindowsRuntimeDefault
    ),
    chatNaming: projectHostChatNamingSettings(settings)
  }
}

/** What `settings.update` accepts: its schema is the list. */
export type RuntimeClientSettingsUpdate = z.output<typeof SettingsUpdate>

export function projectHostNotificationSettings(
  settings: NotificationSettings = getDefaultNotificationSettings()
): RuntimeClientSettings['hostNotifications'] {
  const { enabled, agentTaskComplete, agentNeedsInput, terminalBell } = settings
  return { enabled, agentTaskComplete, agentNeedsInput, terminalBell }
}

export function runtimeClientSettingsUpdateMovesWorktreeRoots(
  updates: RuntimeClientSettingsUpdate
): boolean {
  return (
    updates.worktreeVisibilityDefaults !== undefined ||
    updates.nestWorkspaces !== undefined ||
    updates.workspaceDir !== undefined
  )
}

export function buildRuntimeClientSettingsPatch(
  beforeSettings: Parameters<typeof legacyLaunchTextUpdates>[0] &
    Pick<
      Partial<GlobalSettings>,
      | 'workspaceCleanupPolicy'
      | 'notifications'
      | 'sourceControlAi'
      | 'commitMessageAi'
      | 'nativeChatAppearance'
    >,
  updates: RuntimeClientSettingsUpdate,
  platform: NodeJS.Platform
): Partial<GlobalSettings> {
  const {
    agentDefaultArgs,
    agentDefaultEnv,
    hostNotifications,
    workspaceCleanupPolicy,
    chatNaming,
    nativeChatAppearance,
    terminalMinimumContrastRatio,
    terminalDefaultShellArgs,
    ...otherUpdates
  } = updates
  return {
    ...otherUpdates,
    ...(nativeChatAppearance !== undefined
      ? {
          nativeChatAppearance: mergeNativeChatAppearanceUpdate(
            beforeSettings.nativeChatAppearance,
            nativeChatAppearance
          )
        }
      : {}),
    ...(chatNaming !== undefined
      ? { sourceControlAi: applyHostChatNamingUpdate(beforeSettings, chatNaming) }
      : {}),
    ...hostTerminalPreferencePatch({ terminalMinimumContrastRatio, terminalDefaultShellArgs }),
    ...(workspaceCleanupPolicy !== undefined
      ? {
          workspaceCleanupPolicy: mergeWorkspaceCleanupRulesInput(
            beforeSettings.workspaceCleanupPolicy,
            workspaceCleanupPolicy
          )
        }
      : {}),
    ...(hostNotifications
      ? {
          notifications: {
            ...(beforeSettings.notifications ?? getDefaultNotificationSettings()),
            ...hostNotifications
          }
        }
      : {}),
    // An older client writes Arguments as it reads them, flag included.
    ...(agentDefaultArgs !== undefined || agentDefaultEnv !== undefined
      ? legacyLaunchTextUpdates(beforeSettings, { agentDefaultArgs, agentDefaultEnv }, platform)
      : {}),
    ...(updates.defaultTuiAgent !== undefined ? { newWorkspaceSetupOnly: false } : {}),
    ...(updates.agentDefaultSurface !== undefined ? { agentDefaultSurfaceChosen: true } : {})
  }
}
