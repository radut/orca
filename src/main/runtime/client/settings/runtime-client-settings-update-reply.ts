import type {
  RuntimeClientSettings,
  RuntimeClientSettingsUpdate
} from './runtime-client-settings-shape'

export type HostTerminalThemeSettingKey =
  | 'terminalThemeDark'
  | 'terminalThemeLight'
  | 'terminalUseSeparateLightTheme'

const HOST_TERMINAL_THEME_SETTING_KEYS: readonly HostTerminalThemeSettingKey[] = [
  'terminalThemeDark',
  'terminalThemeLight',
  'terminalUseSeparateLightTheme'
]

/** Paired web tabs merge generic settings.update replies into local settings. Only echo bots, themes, and chat naming when edited.
 *  Scroll to Bottom on Input, the agent exit offer, pinned placement and bare #123 linking are read-only for paired clients, so update replies never carry them and web tabs keep their own. */
export type RuntimeClientSettingsUpdateReply = Omit<
  RuntimeClientSettings,
  | HostTerminalThemeSettingKey
  | 'botsEnabled'
  | 'antigravityChatNaming'
  | 'chatNaming'
  | 'terminalScrollOnUserInput'
  | 'terminalAgentExitResumePrompt'
  | 'showPinnedWorktreesInGroups'
  | 'nativeChatLinkBareGitHubReferences'
  | 'localWindowsRuntimeDefault'
> &
  Partial<
    Pick<
      RuntimeClientSettings,
      HostTerminalThemeSettingKey | 'botsEnabled' | 'antigravityChatNaming' | 'chatNaming'
    >
  >

/** Strip desktop-only chatNaming from settings replies sent to non-desktop callers (#72122). */
export function omitChatNamingForNonDesktopCaller<T extends { chatNaming?: unknown }>(
  settings: T
): T {
  if (!Object.hasOwn(settings, 'chatNaming')) {
    return settings
  }
  const { chatNaming: _chatNaming, ...rest } = settings
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: chatNaming is optional on T.
  return rest as T
}

export function projectRuntimeClientSettingsUpdateReply(
  reply: RuntimeClientSettings,
  updates: RuntimeClientSettingsUpdate
): RuntimeClientSettingsUpdateReply {
  const {
    terminalScrollOnUserInput: _terminalScrollOnUserInput,
    terminalAgentExitResumePrompt: _terminalAgentExitResumePrompt,
    showPinnedWorktreesInGroups: _showPinnedWorktreesInGroups,
    nativeChatLinkBareGitHubReferences: _nativeChatLinkBareGitHubReferences,
    localWindowsRuntimeDefault: _localWindowsRuntimeDefault,
    botsEnabled,
    antigravityChatNaming,
    chatNaming,
    terminalThemeDark,
    terminalThemeLight,
    terminalUseSeparateLightTheme,
    ...rest
  } = reply
  return {
    ...rest,
    ...(updates.botsEnabled !== undefined ? { botsEnabled } : {}),
    ...(updates.antigravityChatNaming !== undefined ? { antigravityChatNaming } : {}),
    ...(updates.chatNaming !== undefined && chatNaming !== undefined ? { chatNaming } : {}),
    ...(HOST_TERMINAL_THEME_SETTING_KEYS.some((key) => updates[key] !== undefined)
      ? { terminalThemeDark, terminalThemeLight, terminalUseSeparateLightTheme }
      : {})
  }
}
