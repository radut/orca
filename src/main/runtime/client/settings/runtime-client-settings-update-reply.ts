import { withoutSettingsLeftOutOfUpdateReply } from './client-readable-settings'
import type { SettingLeftOutOfUpdateReply } from '#shared/rpc-contract/client-ui/client-readable-setting-declarations'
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

function omitCustomAgentEnvForNonDesktopCaller<T extends { env?: unknown }>(
  agents: readonly T[] | undefined
): readonly T[] | undefined {
  if (!Array.isArray(agents)) {
    return agents
  }
  return agents.map((agent) => {
    if (!Object.hasOwn(agent, 'env')) {
      return agent
    }
    const { env: _env, ...rest } = agent
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: env is optional on CustomAcpAgentConfig / CustomCliAgentConfig.
    return rest as T
  })
}

/** Strip desktop-only chatNaming and custom-agent env secrets from settings replies sent to non-desktop callers (#72122). */
export function omitChatNamingForNonDesktopCaller<
  T extends {
    chatNaming?: unknown
    customAcpAgents?: readonly { env?: unknown }[]
    customCliAgents?: readonly { env?: unknown }[]
  }
>(settings: T): T {
  const { chatNaming: _chatNaming, ...withoutNaming } = settings
  const next: Record<string, unknown> = Object.hasOwn(settings, 'chatNaming')
    ? { ...withoutNaming }
    : { ...settings }
  if (Array.isArray(settings.customAcpAgents)) {
    next.customAcpAgents = omitCustomAgentEnvForNonDesktopCaller(settings.customAcpAgents)
  }
  if (Array.isArray(settings.customCliAgents)) {
    next.customCliAgents = omitCustomAgentEnvForNonDesktopCaller(settings.customCliAgents)
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: only strips optional chatNaming and optional env keys from custom agent entries.
  return next as T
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
