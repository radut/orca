import * as z from 'zod'
import type { GlobalSettings } from './global-settings-types'
import {
  DEFAULT_TERMINAL_FONT_WEIGHT_BOLD,
  TERMINAL_FONT_WEIGHT_MAX,
  TERMINAL_FONT_WEIGHT_MIN
} from '../terminal/appearance/terminal-fonts'
import {
  DEFAULT_TERMINAL_PADDING_X,
  DEFAULT_TERMINAL_PADDING_Y
} from '../terminal/appearance/terminal-padding'
import { DEFAULT_TERMINAL_INACTIVE_PANE_OPACITY } from '../terminal/appearance/terminal-pane-opacity'
import {
  MAX_TERMINAL_CONTRAST_RATIO,
  MIN_TERMINAL_CONTRAST_RATIO
} from '../terminal-themes/terminal-minimum-contrast-settings'
import {
  DESKTOP_TERMINAL_SCROLLBACK_ROWS_DEFAULT,
  DESKTOP_TERMINAL_SCROLLBACK_ROWS_MAX,
  DESKTOP_TERMINAL_SCROLLBACK_ROWS_MIN
} from '../terminal/replay/terminal-scrollback-policy'
import { TERMINAL_DEFAULT_WORD_SEPARATOR } from '../terminal/input/terminal-word-separator'

type HostPlatform = 'darwin' | 'win32' | 'linux'

/** How a terminal preference is checked, and what the host uses when its profile has none. */
export type HostTerminalPreferenceSpec = (
  | { kind: 'boolean'; fallback: boolean }
  | { kind: 'number'; min: number; max: number; fallback: number }
  | { kind: 'enum'; values: readonly string[]; fallback: string }
  | { kind: 'text'; max: number; fallback: string }
  /** A hex color such as #3f3f46. */
  | { kind: 'color'; fallback: string }
  /** Null is the default arguments; an empty list passes none. */
  | { kind: 'args'; maxItems: number; max: number }
  /** Null is "Auto": the host picks per theme. */
  | { kind: 'ratio'; min: number; max: number }
) & {
  /** Only these hosts report it; the setting does nothing elsewhere. */
  platforms?: readonly HostPlatform[]
}

const TEXT_MAX = 1024
const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i

/** The desktop's Settings > Terminal and Appearance > Terminal settings a phone edits as that computer's own. */
export const HOST_TERMINAL_PREFERENCE_SPECS = {
  terminalFontSize: { kind: 'number', min: 10, max: 24, fallback: 14 },
  terminalFontFamily: { kind: 'text', max: TEXT_MAX, fallback: '' },
  terminalFontWeight: {
    kind: 'number',
    min: TERMINAL_FONT_WEIGHT_MIN,
    max: TERMINAL_FONT_WEIGHT_MAX,
    fallback: 400
  },
  terminalFontWeightBold: {
    kind: 'number',
    min: TERMINAL_FONT_WEIGHT_MIN,
    max: TERMINAL_FONT_WEIGHT_MAX,
    fallback: DEFAULT_TERMINAL_FONT_WEIGHT_BOLD
  },
  terminalLineHeight: { kind: 'number', min: 1, max: 3, fallback: 1 },
  terminalLigatures: { kind: 'enum', values: ['auto', 'on', 'off'], fallback: 'auto' },
  terminalCursorStyle: { kind: 'enum', values: ['bar', 'block', 'underline'], fallback: 'block' },
  terminalCursorBlink: { kind: 'boolean', fallback: true },
  terminalCursorOpacity: { kind: 'number', min: 0, max: 1, fallback: 1 },
  terminalInactivePaneOpacity: {
    kind: 'number',
    min: 0,
    max: 1,
    fallback: DEFAULT_TERMINAL_INACTIVE_PANE_OPACITY
  },
  terminalDividerThicknessPx: { kind: 'number', min: 1, max: 32, fallback: 3 },
  terminalDividerColorDark: { kind: 'color', fallback: '#3f3f46' },
  terminalDividerColorLight: { kind: 'color', fallback: '#d4d4d8' },
  terminalBackgroundOpacity: { kind: 'number', min: 0, max: 1, fallback: 1 },
  terminalPaddingX: { kind: 'number', min: 0, max: 512, fallback: DEFAULT_TERMINAL_PADDING_X },
  terminalPaddingY: { kind: 'number', min: 0, max: 512, fallback: DEFAULT_TERMINAL_PADDING_Y },
  terminalMouseHideWhileTyping: { kind: 'boolean', fallback: false },
  // The host also reports which of these its OS can draw (windowMaterialChoices).
  windowMaterial: { kind: 'enum', values: ['off', 'translucent', 'blur'], fallback: 'off' },
  claudeCodeThemeSync: { kind: 'boolean', fallback: false },
  terminalGpuAcceleration: { kind: 'enum', values: ['auto', 'on', 'off'], fallback: 'auto' },
  terminalBoldBrightColors: { kind: 'boolean', fallback: true },
  terminalInlineImages: { kind: 'boolean', fallback: true },
  terminalDroppedImagesPreview: { kind: 'boolean', fallback: true },
  terminalMinimumContrastRatio: {
    kind: 'ratio',
    min: MIN_TERMINAL_CONTRAST_RATIO,
    max: MAX_TERMINAL_CONTRAST_RATIO
  },
  terminalScrollOnUserInput: { kind: 'boolean', fallback: true },
  terminalFocusFollowsMouse: { kind: 'boolean', fallback: false },
  terminalClipboardOnSelect: { kind: 'boolean', fallback: false },
  terminalCopyTrimsGutter: { kind: 'boolean', fallback: true },
  terminalAllowOsc52Clipboard: { kind: 'boolean', fallback: true },
  terminalRightClickToPaste: { kind: 'boolean', fallback: false },
  terminalAgentExitResumePrompt: { kind: 'boolean', fallback: true },
  terminalScrollSensitivity: { kind: 'number', min: 0.5, max: 3, fallback: 1.15 },
  terminalFastScrollSensitivity: { kind: 'number', min: 1, max: 10, fallback: 5 },
  terminalTuiScrollSensitivity: { kind: 'number', min: 1, max: 10, fallback: 1 },
  terminalScrollbackRows: {
    kind: 'number',
    min: DESKTOP_TERMINAL_SCROLLBACK_ROWS_MIN,
    max: DESKTOP_TERMINAL_SCROLLBACK_ROWS_MAX,
    fallback: DESKTOP_TERMINAL_SCROLLBACK_ROWS_DEFAULT
  },
  terminalWordSeparator: { kind: 'text', max: 256, fallback: TERMINAL_DEFAULT_WORD_SEPARATOR },
  terminalDefaultShell: {
    kind: 'text',
    max: TEXT_MAX,
    fallback: '',
    platforms: ['darwin', 'linux']
  },
  terminalDefaultShellArgs: {
    kind: 'args',
    maxItems: 64,
    max: TEXT_MAX,
    platforms: ['darwin', 'linux']
  },
  terminalWindowsShell: {
    kind: 'text',
    max: TEXT_MAX,
    fallback: 'powershell.exe',
    platforms: ['win32']
  },
  terminalWindowsPowerShellImplementation: {
    kind: 'enum',
    values: ['auto', 'powershell.exe', 'pwsh.exe'],
    fallback: 'auto',
    platforms: ['win32']
  },
  terminalMacOptionAsAlt: {
    kind: 'enum',
    values: ['auto', 'true', 'false', 'left', 'right'],
    fallback: 'auto',
    platforms: ['darwin']
  },
  terminalJISYenToBackslash: { kind: 'boolean', fallback: false, platforms: ['darwin'] }
} as const satisfies Partial<Record<keyof GlobalSettings, HostTerminalPreferenceSpec>>

export type HostTerminalPreferenceKey = keyof typeof HOST_TERMINAL_PREFERENCE_SPECS

// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the keys of the literal above.
export const HOST_TERMINAL_PREFERENCE_KEYS = Object.keys(
  HOST_TERMINAL_PREFERENCE_SPECS
) as HostTerminalPreferenceKey[]

/** A reported value: what the host's terminals use, or null for an "Auto" ratio or default arguments. */
export type HostTerminalPreferenceValue = boolean | number | string | readonly string[] | null

/** Already reported before this list, so paired browsers keep merging them as before. */
const REPORTED_BEFORE: ReadonlySet<string> = new Set([
  'terminalCopyTrimsGutter',
  'terminalScrollbackRows',
  'terminalWordSeparator',
  'terminalAgentExitResumePrompt'
])

/** Newly reported keys a paired browser keeps as its own, so a settings.update reply never overwrites them. */
export const HOST_TERMINAL_PREFERENCE_BROWSER_LOCAL_KEYS: readonly (keyof GlobalSettings)[] =
  HOST_TERMINAL_PREFERENCE_KEYS.filter((key) => !REPORTED_BEFORE.has(key))

function specFor(key: string): HostTerminalPreferenceSpec | undefined {
  return Object.hasOwn(HOST_TERMINAL_PREFERENCE_SPECS, key)
    ? // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: checked own key of the spec table.
      (HOST_TERMINAL_PREFERENCE_SPECS as Record<string, HostTerminalPreferenceSpec>)[key]
    : undefined
}

/** A value the spec accepts, or undefined. */
export function readHostTerminalPreference(
  key: string,
  value: unknown
): HostTerminalPreferenceValue | undefined {
  const spec = specFor(key)
  if (!spec) {
    return undefined
  }
  switch (spec.kind) {
    case 'boolean':
      return typeof value === 'boolean' ? value : undefined
    case 'number':
      return typeof value === 'number' && value >= spec.min && value <= spec.max ? value : undefined
    case 'ratio':
      return value === null || (typeof value === 'number' && value >= spec.min && value <= spec.max)
        ? value
        : undefined
    case 'enum':
      return typeof value === 'string' && spec.values.includes(value) ? value : undefined
    case 'text':
      return typeof value === 'string' && value.length <= spec.max ? value : undefined
    case 'color':
      return typeof value === 'string' && HEX_COLOR.test(value) ? value : undefined
    case 'args':
      return value === null ||
        (Array.isArray(value) &&
          value.length <= spec.maxItems &&
          value.every((item) => typeof item === 'string' && item.length <= spec.max))
        ? value
        : undefined
  }
}

export function hostTerminalPreferenceSpec(
  key: HostTerminalPreferenceKey
): HostTerminalPreferenceSpec {
  return HOST_TERMINAL_PREFERENCE_SPECS[key]
}

function appliesOn(spec: HostTerminalPreferenceSpec, platform: string): boolean {
  return !spec.platforms || spec.platforms.some((item) => item === platform)
}

/** The keys this host reports on its platform. */
export function hostTerminalPreferenceKeysFor(platform: string): HostTerminalPreferenceKey[] {
  return HOST_TERMINAL_PREFERENCE_KEYS.filter((key) =>
    appliesOn(HOST_TERMINAL_PREFERENCE_SPECS[key], platform)
  )
}

/** The values this host's terminals act on; a missing or out-of-range value reads as the fallback. */
/** The runtime store's settings type is narrower than GlobalSettings; only these keys are read. */
export type HostTerminalPreferenceSource = Partial<Pick<GlobalSettings, HostTerminalPreferenceKey>>

export function projectHostTerminalPreferences(
  settings: HostTerminalPreferenceSource,
  platform: string
): Partial<Record<HostTerminalPreferenceKey, HostTerminalPreferenceValue>> {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: read only through each key's spec.
  const record = settings as Readonly<Record<string, unknown>>
  return Object.fromEntries(
    hostTerminalPreferenceKeysFor(platform).map((key) => {
      const spec: HostTerminalPreferenceSpec = HOST_TERMINAL_PREFERENCE_SPECS[key]
      const value = readHostTerminalPreference(key, record[key])
      return [key, value !== undefined ? value : 'fallback' in spec ? spec.fallback : null]
    })
  )
}

function updateSchema(spec: HostTerminalPreferenceSpec): z.ZodType {
  switch (spec.kind) {
    case 'boolean':
      return z.boolean().optional()
    case 'number':
      return z.number().min(spec.min).max(spec.max).optional()
    case 'ratio':
      return z.number().min(spec.min).max(spec.max).nullable().optional()
    case 'enum':
      return z
        .string()
        .refine((value) => spec.values.includes(value))
        .optional()
    case 'text':
      return z.string().max(spec.max).optional()
    case 'color':
      return z.string().regex(HEX_COLOR).optional()
    case 'args':
      return z.array(z.string().max(spec.max)).max(spec.maxItems).nullable().optional()
  }
}

export type HostTerminalPreferenceUpdate = Partial<
  Omit<
    Pick<GlobalSettings, HostTerminalPreferenceKey>,
    'terminalMinimumContrastRatio' | 'terminalDefaultShellArgs'
  >
> & { terminalMinimumContrastRatio?: number | null; terminalDefaultShellArgs?: string[] | null }

type HostTerminalPreferenceUpdateShape = {
  [K in HostTerminalPreferenceKey]-?: z.ZodOptional<
    z.ZodType<Exclude<HostTerminalPreferenceUpdate[K], undefined>>
  >
}

const updateShapeEntries = Object.fromEntries(
  HOST_TERMINAL_PREFERENCE_KEYS.map((key) => [
    key,
    updateSchema(HOST_TERMINAL_PREFERENCE_SPECS[key])
  ])
)

export const HOST_TERMINAL_PREFERENCE_UPDATE_SHAPE =
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: each key's schema checks the value its spec allows, which is that key's settings type.
  updateShapeEntries as HostTerminalPreferenceUpdateShape

/** Null is "Auto" or the default arguments, which the desktop saves as no value. */
export function hostTerminalPreferencePatch(
  update: HostTerminalPreferenceUpdate
): Partial<GlobalSettings> {
  const { terminalMinimumContrastRatio, terminalDefaultShellArgs, ...rest } = update
  return {
    ...rest,
    ...(terminalMinimumContrastRatio !== undefined
      ? { terminalMinimumContrastRatio: terminalMinimumContrastRatio ?? undefined }
      : {}),
    ...(terminalDefaultShellArgs !== undefined
      ? { terminalDefaultShellArgs: terminalDefaultShellArgs ?? undefined }
      : {})
  }
}
