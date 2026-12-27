import {
  hostAcceptsSettingWrite,
  readHostOwnedSetting,
  type HostOwnedSettings
} from '../../../src/shared/settings/host-owned-settings'
import {
  HOST_CHAT_PREFERENCE_SWITCH_KEYS,
  type HostChatPreferences,
  type HostChatPreferenceSwitchKey
} from '../../../src/shared/settings/host-chat-preferences'
import {
  isAgentChatPermissionMode,
  type AgentChatPermissionMode
} from '../../../src/shared/agent-launch/permissions/agent-chat-permission-mode'
import { resolveNativeChatAppearanceSettings } from '../../../src/shared/native-chat/settings/native-chat-appearance-settings'
import { settingsField } from './mobile-settings-projection'

export type HostChatSwitchKey =
  | 'nativeChatAutoName'
  | 'nativeChatAutoContinueAfterUsageLimit'
  | 'nativeChatIdleCompaction'

export type HostChatAutomationKey =
  | 'automationRunIdleCloseMinutes'
  | 'automationRunWaitingCloseMinutes'

/** Workspace and Git defaults the same computer applies when it creates or deletes a workspace. */
export type HostWorkspaceSettingKey =
  | 'nestWorkspaces'
  | 'refreshLocalBaseRefOnWorktreeCreate'
  | 'branchPrefix'
  | 'branchPrefixCustom'
  | 'deleteOrcaChatsWithWorkspace'
  | 'deleteAgentTranscriptsWithWorkspace'
  | 'deleteChatHistoryWithWorkspace'

/** Agent launch and behavior defaults the same computer applies when it starts an agent. */
export type HostAgentSettingKey =
  | 'agentDefaultSurface'
  | 'codexShareHistoryAcrossAccounts'
  | 'nativeChatInheritShellEnvironment'
  | 'nativeChatShellEnvironmentVariables'
  | 'sharedInstructionsEnabled'
  | 'sharedInstructions'
  | 'sharedInstructionsForBots'

/** The computer's own chat window and chat preferences, as its desktop Settings > Chat shows them. */
export type HostChatPreferenceKey =
  | HostChatPreferenceSwitchKey
  | 'nativeChatAppearance'
  | 'nativeChatPermissionMode'

export type HostChatSettingKey =
  | HostChatSwitchKey
  | HostChatAutomationKey
  | 'nativeChatIdleStopMinutes'
  | HostWorkspaceSettingKey
  | HostAgentSettingKey
  | HostChatPreferenceKey

export const HOST_CHAT_SWITCH_KEYS: readonly HostChatSwitchKey[] = [
  'nativeChatAutoName',
  'nativeChatAutoContinueAfterUsageLimit',
  'nativeChatIdleCompaction'
]

export const HOST_CHAT_AUTOMATION_KEYS: readonly HostChatAutomationKey[] = [
  'automationRunIdleCloseMinutes',
  'automationRunWaitingCloseMinutes'
]

const HOST_WORKSPACE_SETTING_KEYS: readonly HostWorkspaceSettingKey[] = [
  'nestWorkspaces',
  'refreshLocalBaseRefOnWorktreeCreate',
  'branchPrefix',
  'branchPrefixCustom',
  'deleteOrcaChatsWithWorkspace',
  'deleteAgentTranscriptsWithWorkspace',
  'deleteChatHistoryWithWorkspace'
]

const HOST_CHAT_SETTING_KEYS: readonly Exclude<HostChatSettingKey, HostChatPreferenceKey>[] = [
  ...HOST_CHAT_SWITCH_KEYS,
  'nativeChatIdleStopMinutes',
  ...HOST_CHAT_AUTOMATION_KEYS,
  'agentDefaultSurface',
  'codexShareHistoryAcrossAccounts',
  'nativeChatInheritShellEnvironment',
  'nativeChatShellEnvironmentVariables',
  'sharedInstructionsEnabled',
  'sharedInstructions',
  'sharedInstructionsForBots',
  ...HOST_WORKSPACE_SETTING_KEYS
]

const HOST_CHAT_PREFERENCE_KEYS: readonly HostChatPreferenceKey[] = [
  ...HOST_CHAT_PREFERENCE_SWITCH_KEYS,
  'nativeChatAppearance',
  'nativeChatPermissionMode'
]

export function isHostChatSettingKey(key: string): key is HostChatSettingKey {
  return (
    HOST_CHAT_SETTING_KEYS.some((k) => k === key) ||
    HOST_CHAT_PREFERENCE_KEYS.some((k) => k === key)
  )
}

export type HostChatSettings = Partial<
  Pick<HostOwnedSettings, Exclude<HostChatSettingKey, HostChatPreferenceKey>>
> &
  Partial<HostChatPreferences> & {
    nativeChatPermissionMode?: AgentChatPermissionMode
    /** The host applied a history cleanup change it has not saved yet. */
    historyCleanupUnsaved?: true
  }

/** Only a host that lists the key accepts it; older hosts' strict settings.update would refuse the write. */
function hostListsWrite(record: Readonly<Record<string, unknown>>, key: string): boolean {
  const accepted = record.hostSettingWrites
  return Array.isArray(accepted) && accepted.includes(key)
}

function copyPreferences(
  record: Readonly<Record<string, unknown>>,
  result: HostChatSettings
): void {
  for (const key of HOST_CHAT_PREFERENCE_SWITCH_KEYS) {
    const value = record[key]
    if (typeof value === 'boolean' && hostListsWrite(record, key)) {
      result[key] = value
    }
  }
  const appearance = record.nativeChatAppearance
  if (
    appearance &&
    typeof appearance === 'object' &&
    hostListsWrite(record, 'nativeChatAppearance')
  ) {
    result.nativeChatAppearance = resolveNativeChatAppearanceSettings(appearance)
  }
  const mode = record.nativeChatPermissionMode
  if (isAgentChatPermissionMode(mode) && hostListsWrite(record, 'nativeChatPermissionMode')) {
    result.nativeChatPermissionMode = mode
  }
}

function copyAccepted<K extends Exclude<HostChatSettingKey, HostChatPreferenceKey>>(
  record: Readonly<Record<string, unknown>>,
  key: K,
  result: HostChatSettings
): void {
  const value = hostAcceptsSettingWrite(record, key) ? readHostOwnedSetting(record, key) : undefined
  if (value !== undefined) {
    result[key] = value
  }
}

/** The settings this host both reports and accepts; an older host leaves the rest out, so their rows hide. */
export function hostChatSettings(settings: unknown): HostChatSettings {
  if (settings === null || typeof settings !== 'object') {
    return {}
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a non-null object; every field is parsed by its schema below.
  const record = settings as Readonly<Record<string, unknown>>
  const result: HostChatSettings = {}
  for (const key of HOST_CHAT_SETTING_KEYS) {
    copyAccepted(record, key, result)
  }
  copyPreferences(record, result)
  if (record.historyCleanupUnsaved === true) {
    result.historyCleanupUnsaved = true
  }
  return result
}

/** The settings member of a settings.get / settings.update reply, or undefined. */
export function hostChatSettingsFromReply(reply: unknown): HostChatSettings {
  return hostChatSettings(settingsField(reply, 'settings'))
}
