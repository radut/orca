import type { GlobalSettings } from '#shared/settings/global-settings-types'
import type { HostOwnedSettingKey } from '#shared/settings/host-owned-settings'

type BooleanSettingKey = {
  [K in keyof GlobalSettings]-?: NonNullable<GlobalSettings[K]> extends boolean ? K : never
}[keyof GlobalSettings]

/** A row whose Settings switch only flips one boolean through updateSettings; host-owned keys need the Settings host picker. */
export type SettingsSearchSwitch = {
  key: Exclude<BooleanSettingKey, HostOwnedSettingKey>
  whenUnset: boolean
  /** The row reads "ask before…" while the setting stores "skip…". */
  inverted?: true
}

export function readSettingsSearchSwitch(
  settings: Partial<GlobalSettings>,
  setting: SettingsSearchSwitch
): boolean {
  const stored = settings[setting.key]
  const value = typeof stored === 'boolean' ? stored : setting.whenUnset
  return setting.inverted ? !value : value
}

export function toggleSettingsSearchSwitch(
  settings: Partial<GlobalSettings>,
  setting: SettingsSearchSwitch
): Partial<GlobalSettings> {
  const next = !readSettingsSearchSwitch(settings, setting)
  return { [setting.key]: setting.inverted ? !next : next }
}

export function settingsSwitch(
  key: SettingsSearchSwitch['key'],
  whenUnset: boolean,
  inverted?: 'inverted'
): SettingsSearchSwitch {
  return inverted ? { key, whenUnset, inverted: true } : { key, whenUnset }
}
