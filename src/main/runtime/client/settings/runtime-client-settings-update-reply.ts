import {
  withoutSettingsLeftOutOfUpdateReply,
  type SettingLeftOutOfUpdateReply
} from './client-readable-settings'
import type { RuntimeClientSettings } from '#shared/rpc-contract/client-ui/client-settings-rpc-results'
import type { RuntimeClientSettingsUpdate } from './runtime-client-settings-shape'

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
 *  Settings marked `leftOutOfUpdateReply` are read-only for paired clients, so web tabs keep their own. */
export type RuntimeClientSettingsUpdateReply = Omit<
  RuntimeClientSettings,
  | HostTerminalThemeSettingKey
  | 'botsEnabled'
  | 'antigravityChatNaming'
  | 'chatNaming'
  | SettingLeftOutOfUpdateReply
  | 'localWindowsRuntimeDefault'
  | 'newChatsStartIn'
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
    localWindowsRuntimeDefault: _localWindowsRuntimeDefault,
    newChatsStartIn: _newChatsStartIn,
    botsEnabled,
    antigravityChatNaming,
    chatNaming,
    terminalThemeDark,
    terminalThemeLight,
    terminalUseSeparateLightTheme,
    ...rest
  } = withoutSettingsLeftOutOfUpdateReply(reply)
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
