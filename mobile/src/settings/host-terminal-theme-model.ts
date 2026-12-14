import {
  hostAcceptsSettingWrite,
  readHostOwnedSetting,
  type HostOwnedSettings
} from '../../../src/shared/settings/host-owned-settings'
import { TERMINAL_THEME_CATALOG } from '../../../src/shared/terminal-themes/terminal-theme-catalog'
import {
  HOST_TERMINAL_PREFERENCE_KEYS,
  readHostTerminalPreference,
  type HostTerminalPreferenceKey,
  type HostTerminalPreferenceValue
} from '../../../src/shared/settings/host-terminal-preferences'
import { settingsField } from './mobile-settings-projection'

export type HostTerminalThemeKey =
  | 'terminalThemeDark'
  | 'terminalThemeLight'
  | 'terminalUseSeparateLightTheme'

/** The computer's terminal theme plus the rest of its desktop terminal settings it accepts from a phone. */
export type HostTerminalThemeSettings = Partial<Pick<HostOwnedSettings, HostTerminalThemeKey>> &
  Partial<Record<HostTerminalPreferenceKey, HostTerminalPreferenceValue>> & {
    /** The window materials the computer's OS draws. */
    windowMaterialChoices?: readonly string[]
  }

/** Only a host that lists the key accepts it; older hosts' strict settings.update would refuse the write. */
function hostListsWrite(record: Readonly<Record<string, unknown>>, key: string): boolean {
  const accepted = record.hostSettingWrites
  return Array.isArray(accepted) && accepted.includes(key)
}

function copyPreferences(
  record: Readonly<Record<string, unknown>>,
  result: Record<string, unknown>
): void {
  for (const key of HOST_TERMINAL_PREFERENCE_KEYS) {
    const value = readHostTerminalPreference(key, record[key])
    if (value !== undefined && hostListsWrite(record, key)) {
      result[key] = value
    }
  }
  const choices = record.windowMaterialChoices
  if (Array.isArray(choices) && choices.every((choice) => typeof choice === 'string')) {
    result.windowMaterialChoices = choices
  }
}

const HOST_TERMINAL_THEME_KEYS: readonly HostTerminalThemeKey[] = [
  'terminalThemeDark',
  'terminalThemeLight',
  'terminalUseSeparateLightTheme'
]

/** The terminal theme settings this host both reports and accepts; an older host leaves the rest out, so their rows hide. */
export function hostTerminalThemeSettings(settings: unknown): HostTerminalThemeSettings {
  if (settings === null || typeof settings !== 'object') {
    return {}
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a non-null object; every field is parsed by its schema below.
  const record = settings as Readonly<Record<string, unknown>>
  const result: Record<string, unknown> = {}
  for (const key of HOST_TERMINAL_THEME_KEYS) {
    const value = hostAcceptsSettingWrite(record, key)
      ? readHostOwnedSetting(record, key)
      : undefined
    if (value !== undefined) {
      result[key] = value
    }
  }
  copyPreferences(record, result)
  return result
}

/** The settings member of a settings.get / settings.update reply, or undefined. */
export function hostTerminalThemeSettingsFromReply(reply: unknown): HostTerminalThemeSettings {
  return hostTerminalThemeSettings(settingsField(reply, 'settings'))
}

export type TerminalThemeChoice = { name: string; background?: string; foreground?: string }

const BUILT_IN_THEME_CHOICES: readonly TerminalThemeChoice[] = Object.keys(TERMINAL_THEME_CATALOG)
  .sort((a, b) => a.localeCompare(b))
  .map((name) => ({
    name,
    background: TERMINAL_THEME_CATALOG[name]?.background,
    foreground: TERMINAL_THEME_CATALOG[name]?.foreground
  }))

/** Built-in themes, plus the host's current one when it is a custom, plugin or newer-host theme. */
export function terminalThemeChoices(current: string | undefined): readonly TerminalThemeChoice[] {
  if (!current || Object.hasOwn(TERMINAL_THEME_CATALOG, current)) {
    return BUILT_IN_THEME_CHOICES
  }
  return [{ name: current }, ...BUILT_IN_THEME_CHOICES]
}
