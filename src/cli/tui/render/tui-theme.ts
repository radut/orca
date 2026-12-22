// Midnight Commander palette in the 16 ANSI colors, with NO_COLOR and ASCII-border fallbacks.

/** Packed style: fg (5 bits, 16 = default), bg (5 bits), then bold, inverse, dim and underline. */
export type CellStyle = number

const DEFAULT_COLOR = 16
const BOLD = 1 << 10
const INVERSE = 1 << 11
const DIM = 1 << 12
const UNDERLINE = 1 << 13

export function makeStyle(
  fg: number = DEFAULT_COLOR,
  bg: number = DEFAULT_COLOR,
  flags: { bold?: boolean; inverse?: boolean; dim?: boolean; underline?: boolean } = {}
): CellStyle {
  return (
    fg |
    (bg << 5) |
    (flags.bold ? BOLD : 0) |
    (flags.inverse ? INVERSE : 0) |
    (flags.dim ? DIM : 0) |
    (flags.underline ? UNDERLINE : 0)
  )
}

export const PLAIN_STYLE: CellStyle = makeStyle()

export type TuiCapabilities = { color: boolean; unicode: boolean }

export function detectCapabilities(
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform,
  forceAscii: boolean
): TuiCapabilities {
  const color = !env.NO_COLOR && env.TERM !== 'dumb'
  const locale = env.LC_ALL || env.LC_CTYPE || env.LANG || ''
  const unicode =
    !forceAscii && (platform === 'win32' ? true : /utf-?8/i.test(locale) || locale === '')
  return { color, unicode }
}

/** SGR for one style; without color only bold, inverse and underline survive. */
export function sgr(style: CellStyle, caps: TuiCapabilities): string {
  const parts = ['0']
  if (style & BOLD) {
    parts.push('1')
  }
  if (style & DIM && caps.color) {
    parts.push('2')
  }
  if (style & UNDERLINE) {
    parts.push('4')
  }
  if (style & INVERSE) {
    parts.push('7')
  }
  if (caps.color) {
    const fg = style & 31
    const bg = (style >> 5) & 31
    if (fg !== DEFAULT_COLOR) {
      parts.push(String(fg < 8 ? 30 + fg : 90 + fg - 8))
    }
    if (bg !== DEFAULT_COLOR) {
      parts.push(String(bg < 8 ? 40 + bg : 100 + bg - 8))
    }
  }
  return `\x1b[${parts.join(';')}m`
}

export type TuiStatus = 'waiting' | 'working' | 'done' | 'idle'

export type TuiTheme = {
  caps: TuiCapabilities
  panel: CellStyle
  panelBorder: CellStyle
  panelTitle: CellStyle
  panelTitleActive: CellStyle
  cursor: CellStyle
  cursorInactive: CellStyle
  muted: CellStyle
  heading: CellStyle
  status: Record<TuiStatus, CellStyle>
  barKey: CellStyle
  barLabel: CellStyle
  topBar: CellStyle
  dialog: CellStyle
  dialogTitle: CellStyle
  dialogInput: CellStyle
  dialogCursor: CellStyle
  match: CellStyle
  notice: CellStyle
  error: CellStyle
  box: BoxChars
  glyph: { expanded: string; collapsed: string; leaf: string; status: Record<TuiStatus, string> }
}

export type BoxChars = { h: string; v: string; tl: string; tr: string; bl: string; br: string }

const BLACK = 0
const RED = 1
const GREEN = 2
const BLUE = 4
const CYAN = 6
const WHITE = 7
const GRAY = 8
const BRIGHT_GREEN = 10
const BRIGHT_YELLOW = 11
const BRIGHT_MAGENTA = 13
const BRIGHT_CYAN = 14
const BRIGHT_WHITE = 15

export function buildTheme(caps: TuiCapabilities): TuiTheme {
  const box: BoxChars = caps.unicode
    ? { h: '─', v: '│', tl: '┌', tr: '┐', bl: '└', br: '┘' }
    : { h: '-', v: '|', tl: '+', tr: '+', bl: '+', br: '+' }
  const glyph = caps.unicode
    ? {
        expanded: '▾',
        collapsed: '▸',
        leaf: ' ',
        status: { waiting: '●', working: '◐', done: '✓', idle: '·' }
      }
    : {
        expanded: '-',
        collapsed: '+',
        leaf: ' ',
        status: { waiting: '!', working: '*', done: 'v', idle: '.' }
      }
  if (!caps.color) {
    const plain = PLAIN_STYLE
    return {
      caps,
      panel: plain,
      panelBorder: plain,
      panelTitle: plain,
      panelTitleActive: makeStyle(undefined, undefined, { inverse: true }),
      cursor: makeStyle(undefined, undefined, { inverse: true }),
      cursorInactive: makeStyle(undefined, undefined, { underline: true }),
      muted: plain,
      heading: makeStyle(undefined, undefined, { bold: true }),
      status: {
        waiting: makeStyle(undefined, undefined, { bold: true }),
        working: plain,
        done: plain,
        idle: plain
      },
      barKey: plain,
      barLabel: makeStyle(undefined, undefined, { inverse: true }),
      topBar: makeStyle(undefined, undefined, { inverse: true }),
      dialog: plain,
      dialogTitle: makeStyle(undefined, undefined, { bold: true }),
      dialogInput: makeStyle(undefined, undefined, { underline: true }),
      dialogCursor: makeStyle(undefined, undefined, { inverse: true }),
      match: makeStyle(undefined, undefined, { bold: true }),
      notice: makeStyle(undefined, undefined, { inverse: true }),
      error: makeStyle(undefined, undefined, { bold: true, inverse: true }),
      box,
      glyph
    }
  }
  return {
    caps,
    panel: makeStyle(WHITE, BLUE),
    panelBorder: makeStyle(WHITE, BLUE),
    panelTitle: makeStyle(WHITE, BLUE),
    panelTitleActive: makeStyle(BLACK, CYAN),
    cursor: makeStyle(BLACK, CYAN),
    cursorInactive: makeStyle(BLACK, WHITE),
    muted: makeStyle(BRIGHT_CYAN, BLUE),
    heading: makeStyle(BRIGHT_YELLOW, BLUE, { bold: true }),
    status: {
      waiting: makeStyle(BRIGHT_MAGENTA, BLUE, { bold: true }),
      working: makeStyle(BRIGHT_YELLOW, BLUE),
      done: makeStyle(BRIGHT_GREEN, BLUE),
      idle: makeStyle(GRAY, BLUE)
    },
    barKey: makeStyle(BRIGHT_WHITE, BLACK),
    barLabel: makeStyle(BLACK, CYAN),
    topBar: makeStyle(BLACK, CYAN),
    dialog: makeStyle(BLACK, WHITE),
    dialogTitle: makeStyle(BLUE, WHITE, { bold: true }),
    dialogInput: makeStyle(BLACK, CYAN),
    dialogCursor: makeStyle(BLACK, CYAN),
    match: makeStyle(RED, WHITE, { bold: true }),
    notice: makeStyle(BLACK, GREEN),
    error: makeStyle(BRIGHT_WHITE, RED, { bold: true }),
    box,
    glyph
  }
}

export const STATUS_LABEL: Record<TuiStatus, string> = {
  waiting: 'waiting for you',
  working: 'working',
  done: 'done',
  idle: 'idle'
}
