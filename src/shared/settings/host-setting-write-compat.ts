import type { HostOwnedSettingKey } from './host-owned-settings'

// COMPAT(host-setting-writes): hosts older than `hostSettingWrites` accept exactly the keys they report from this set.
const HOST_SETTINGS_WRITABLE_WHEN_REPORTED: ReadonlySet<string> = new Set<HostOwnedSettingKey>([
  'branchPrefix',
  'branchPrefixCustom',
  'nestWorkspaces',
  'refreshLocalBaseRefOnWorktreeCreate',
  'localBaseRefSuggestionDismissed',
  'codexShareHistoryAcrossAccounts',
  'deleteChatHistoryWithWorkspace',
  'deleteOrcaChatsWithWorkspace',
  'deleteAgentTranscriptsWithWorkspace',
  'nativeChatAutoContinueAfterUsageLimit',
  'nativeChatIdleStopMinutes',
  'nativeChatInheritShellEnvironment',
  'nativeChatShellEnvironmentVariables',
  'agentDefaultSurface',
  'terminalThemeDark',
  'terminalThemeLight',
  'terminalUseSeparateLightTheme',
  'antigravityGoogleSignIn',
  'antigravityServerAutoUpdateEnabled',
  'providerAccountOrder',
  'nativeChatAutoName'
])

/** Whether the host that sent `settings` accepts a write to `key` (settings.update is strict). */
export function hostAcceptsSettingWrite(
  settings: Readonly<Record<string, unknown>>,
  key: HostOwnedSettingKey
): boolean {
  const accepted = settings.hostSettingWrites
  return Array.isArray(accepted)
    ? accepted.includes(key)
    : HOST_SETTINGS_WRITABLE_WHEN_REPORTED.has(key)
}
