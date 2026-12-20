import type { Translate } from '../i18n/mobile-i18n'
import {
  hostTerminalPreferenceSpec,
  type HostTerminalPreferenceKey,
  type HostTerminalPreferenceSpec,
  type HostTerminalPreferenceValue
} from '../../../src/shared/settings/host-terminal-preferences'
import type { HostTerminalThemeSettings } from './host-terminal-theme-model'
import { numberOptions, type HostSettingGroup, type HostSettingRow } from './host-setting-rows'
import { shellArgRows } from './host-terminal-shell-arg-rows'
import {
  hostTerminalEmptyLabel,
  hostTerminalEnumLabel,
  hostTerminalPreferenceTitle
} from './host-terminal-preference-copy'

type WritePreference = (key: HostTerminalPreferenceKey, value: HostTerminalPreferenceValue) => void

function steps(min: number, max: number, step: number): number[] {
  const values: number[] = []
  for (let value = min; value <= max + 1e-9; value += step) {
    values.push(Math.round(value * 100) / 100)
  }
  return values
}

const AUTO_RATIO = 'auto'
type NumberFormat = 'plain' | 'px' | 'percent' | 'times' | 'lines'

const PADDING_PX = [0, 2, 4, 6, 8, 10, 12, 16, 20, 24, 32, 48, 64]
const SCROLLBACK_ROWS = [1_000, 2_000, 5_000, 10_000, 20_000, 50_000]

// Presets per numeric preference; keys not listed offer only the computer's own value.
const NUMBER_PRESETS: Partial<
  Record<HostTerminalPreferenceKey, { values: number[]; format: NumberFormat }>
> = {
  terminalFontSize: { values: steps(10, 24, 1), format: 'px' },
  terminalFontWeight: { values: steps(100, 900, 100), format: 'plain' },
  terminalFontWeightBold: { values: steps(100, 900, 100), format: 'plain' },
  terminalLineHeight: { values: steps(1, 3, 0.1), format: 'times' },
  terminalCursorOpacity: { values: steps(0, 1, 0.05), format: 'percent' },
  terminalInactivePaneOpacity: { values: steps(0, 1, 0.05), format: 'percent' },
  terminalBackgroundOpacity: { values: steps(0, 1, 0.05), format: 'percent' },
  terminalDividerThicknessPx: { values: steps(1, 32, 1), format: 'px' },
  terminalPaddingX: { values: PADDING_PX, format: 'px' },
  terminalPaddingY: { values: PADDING_PX, format: 'px' },
  terminalScrollSensitivity: { values: steps(0.5, 3, 0.25), format: 'times' },
  terminalFastScrollSensitivity: { values: steps(1, 10, 0.5), format: 'times' },
  terminalTuiScrollSensitivity: { values: steps(1, 10, 1), format: 'times' },
  terminalScrollbackRows: { values: SCROLLBACK_ROWS, format: 'lines' }
}

// The phone picks from presets; a value set on the computer stays selectable.
function numberChoices(
  key: HostTerminalPreferenceKey,
  t: Translate
): {
  values: number[]
  label: (value: number) => string
} {
  const preset = NUMBER_PRESETS[key]
  if (!preset) {
    return { values: [], label: String }
  }
  const formats: Record<NumberFormat, (value: number) => string> = {
    plain: String,
    px: (value) => t('settings.hostTerminalPreferences.pixels', '{{count}} px', { count: value }),
    percent: (value) => `${Math.round(value * 100)}%`,
    times: (value) => `${value}×`,
    lines: (value) =>
      t('settings.hostTerminalPreferences.rows', '{{count}} lines', { count: value })
  }
  return { values: preset.values, label: formats[preset.format] }
}

function preferenceRow(
  key: HostTerminalPreferenceKey,
  settings: HostTerminalThemeSettings,
  write: WritePreference,
  t: Translate
): HostSettingRow[] {
  const spec = hostTerminalPreferenceSpec(key)
  if (spec.kind === 'args') {
    return shellArgRows(key, settings, write, t)
  }
  return [singleRow(key, spec, settings, write, t)]
}

function singleRow(
  key: HostTerminalPreferenceKey,
  spec: Exclude<HostTerminalPreferenceSpec, { kind: 'args' }>,
  settings: HostTerminalThemeSettings,
  write: WritePreference,
  t: Translate
): HostSettingRow {
  const value = settings[key]
  const rowTitle = hostTerminalPreferenceTitle(key, t)
  switch (spec.kind) {
    case 'boolean':
      return {
        kind: 'switch',
        id: key,
        title: rowTitle,
        value: typeof value === 'boolean' ? value : undefined,
        onChange: (next) => write(key, next)
      }
    case 'text':
      return {
        kind: 'text',
        id: key,
        title: rowTitle,
        value: typeof value === 'string' ? value : undefined,
        emptyLabel: hostTerminalEmptyLabel(key, t),
        keepWhitespace: key === 'terminalWordSeparator',
        onChange: (next) => write(key, next)
      }
    case 'color':
      return {
        kind: 'text',
        id: key,
        title: rowTitle,
        value: typeof value === 'string' ? value : undefined,
        emptyLabel: spec.fallback,
        message: t(
          'settings.hostTerminalPreferences.colorMessage',
          'A hex color such as {{example}}.',
          { example: spec.fallback }
        ),
        placeholder: spec.fallback,
        // An empty field restores the computer's default color.
        onChange: (next) => write(key, next || spec.fallback)
      }
    case 'enum': {
      const allowed =
        key === 'windowMaterial' && settings.windowMaterialChoices
          ? spec.values.filter((candidate) => settings.windowMaterialChoices?.includes(candidate))
          : spec.values
      return {
        kind: 'choice',
        id: key,
        title: rowTitle,
        value: typeof value === 'string' ? value : undefined,
        options: allowed.map((option) => ({
          value: option,
          label: hostTerminalEnumLabel(key, option, t)
        })),
        onChange: (next) => write(key, next)
      }
    }
    case 'number': {
      const choices = numberChoices(key, t)
      const current = typeof value === 'number' ? value : undefined
      return {
        kind: 'choice',
        id: key,
        title: rowTitle,
        value: current === undefined ? undefined : String(current),
        options: numberOptions(choices.values, current, choices.label),
        onChange: (next) => write(key, Number(next))
      }
    }
    case 'ratio': {
      const current = typeof value === 'number' ? value : undefined
      const ratio = (amount: number): string =>
        amount === 1 ? t('settings.hostTerminalPreferences.off', 'Off') : `${amount}:1`
      return {
        kind: 'choice',
        id: key,
        title: rowTitle,
        value: value === undefined ? undefined : value === null ? AUTO_RATIO : String(value),
        options: [
          { value: AUTO_RATIO, label: t('settings.hostTerminalPreferences.auto', 'Auto') },
          ...numberOptions([1, 3, 4.5, 7], current, ratio)
        ],
        onChange: (next) => write(key, next === AUTO_RATIO ? null : Number(next))
      }
    }
  }
}

/** The computer's desktop Settings > Terminal and Appearance > Terminal, grouped as there. */
export function hostTerminalPreferenceGroups({
  settings,
  write,
  t
}: {
  settings: HostTerminalThemeSettings | null
  write: WritePreference
  t: Translate
}): HostSettingGroup[] {
  if (!settings) {
    return []
  }
  const rows = (keys: HostTerminalPreferenceKey[]): HostSettingRow[] =>
    keys.flatMap((key) => preferenceRow(key, settings, write, t))
  return [
    {
      id: 'terminal-claude-theme',
      footer: t(
        'settings.hostTerminalPreferences.claudeCodeThemeSyncFooter',
        'Claude Code follows this computer’s terminal theme.'
      ),
      rows: rows(['claudeCodeThemeSync'])
    },
    {
      id: 'terminal-font',
      title: t('settings.hostTerminalPreferences.fontTitle', 'Font'),
      footer: t(
        'settings.hostTerminalPreferences.fontFooter',
        'Terminals in Orca on this computer. The phone’s own font is under Font and size.'
      ),
      rows: rows([
        'terminalFontFamily',
        'terminalFontSize',
        'terminalFontWeight',
        'terminalFontWeightBold',
        'terminalLineHeight',
        'terminalLigatures'
      ])
    },
    {
      id: 'terminal-cursor',
      title: t('settings.hostTerminalPreferences.cursorTitle', 'Cursor'),
      rows: rows(['terminalCursorStyle', 'terminalCursorBlink', 'terminalCursorOpacity'])
    },
    {
      id: 'terminal-window',
      title: t('settings.hostTerminalPreferences.windowTitle', 'Window and panes'),
      footer: t(
        'settings.hostTerminalPreferences.windowFooter',
        'A new window material shows after Orca restarts on this computer.'
      ),
      rows: rows([
        'windowMaterial',
        'terminalBackgroundOpacity',
        'terminalPaddingX',
        'terminalPaddingY',
        'terminalInactivePaneOpacity',
        'terminalDividerThicknessPx',
        'terminalDividerColorDark',
        'terminalDividerColorLight',
        'terminalMouseHideWhileTyping'
      ])
    },
    {
      id: 'terminal-rendering',
      title: t('settings.hostTerminalPreferences.renderingTitle', 'Rendering'),
      rows: rows([
        'terminalGpuAcceleration',
        'terminalMinimumContrastRatio',
        'terminalBoldBrightColors',
        'terminalInlineImages',
        'terminalDroppedImagesPreview'
      ])
    },
    {
      id: 'terminal-interaction',
      title: t('settings.hostTerminalPreferences.interactionTitle', 'Interaction'),
      rows: rows([
        'terminalScrollOnUserInput',
        'terminalFocusFollowsMouse',
        'terminalClipboardOnSelect',
        'terminalCopyTrimsGutter',
        'terminalAllowOsc52Clipboard',
        'terminalRightClickToPaste',
        'terminalAgentExitResumePrompt',
        'terminalScrollSensitivity',
        'terminalFastScrollSensitivity',
        'terminalTuiScrollSensitivity'
      ])
    },
    {
      id: 'terminal-shell',
      title: t('settings.hostTerminalPreferences.shellTitle', 'Shell'),
      footer: t(
        'settings.hostTerminalPreferences.shellFooter',
        'What new terminals on this computer start: a shell name on its PATH or a full path.'
      ),
      rows: rows([
        'terminalDefaultShell',
        'terminalDefaultShellArgs',
        'terminalWindowsShell',
        'terminalWindowsPowerShellImplementation'
      ])
    },
    {
      id: 'terminal-advanced',
      title: t('settings.hostTerminalPreferences.advancedTitle', 'Advanced'),
      rows: rows([
        'terminalScrollbackRows',
        'terminalWordSeparator',
        'terminalMacOptionAsAlt',
        'terminalJISYenToBackslash'
      ])
    }
  ]
}
