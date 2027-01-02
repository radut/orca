import type { Translate } from '../i18n/mobile-i18n'
import type {
  HostTerminalPreferenceKey,
  HostTerminalPreferenceValue
} from '../../../src/shared/settings/host-terminal-preferences'
import type { HostTerminalThemeSettings } from './host-terminal-theme-model'
import type { HostSettingRow } from './host-setting-rows'
import { hostTerminalPreferenceTitle } from './host-terminal-preference-copy'

const DEFAULT_ARGS = 'default'
const CUSTOM_ARGS = 'custom'

// Desktop takes one argument per line; the phone's one-line field separates them with spaces.
export function shellArgRows(
  key: HostTerminalPreferenceKey,
  settings: HostTerminalThemeSettings,
  write: (key: HostTerminalPreferenceKey, value: HostTerminalPreferenceValue) => void,
  t: Translate
): HostSettingRow[] {
  const value = settings[key]
  // Arguments apply to a chosen shell; the system shell starts with its own.
  if (value === undefined || !settings.terminalDefaultShell) {
    return []
  }
  const args = Array.isArray(value) ? value : null
  const mode: HostSettingRow = {
    kind: 'choice',
    id: key,
    title: hostTerminalPreferenceTitle(key, t),
    value: args === null ? DEFAULT_ARGS : CUSTOM_ARGS,
    options: [
      {
        value: DEFAULT_ARGS,
        label: t('settings.hostTerminalPreferences.shellArgsDefault', '-l (default)')
      },
      { value: CUSTOM_ARGS, label: t('settings.hostTerminalPreferences.shellArgsCustom', 'Custom') }
    ],
    onChange: (next) => write(key, next === DEFAULT_ARGS ? null : (args ?? []))
  }
  if (args === null) {
    return [mode]
  }
  return [
    mode,
    {
      kind: 'text',
      id: `${key}-custom`,
      title: t('settings.hostTerminalPreferences.shellArgsCustomTitle', 'Custom arguments'),
      value: args.join(' '),
      emptyLabel: t('settings.hostTerminalPreferences.shellArgsNone', 'None'),
      message: t(
        'settings.hostTerminalPreferences.shellArgsMessage',
        'Separate arguments with spaces. Leave it empty to pass no arguments.'
      ),
      placeholder: t('settings.hostTerminalPreferences.shellArgsPlaceholder', '--rcfile ~/.bashrc'),
      onChange: (next) =>
        write(
          key,
          next.split(/\s+/).filter((item) => item.length > 0)
        )
    }
  ]
}
