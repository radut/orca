// Terminal cell widths per grapheme: wide CJK and emoji take two cells, marks take none.

const WIDE_RANGES: readonly (readonly [number, number])[] = [
  [0x1100, 0x115f],
  [0x2329, 0x232a],
  [0x2e80, 0x303e],
  [0x3041, 0x33ff],
  [0x3400, 0x4dbf],
  [0x4e00, 0x9fff],
  [0xa000, 0xa4cf],
  [0xa960, 0xa97f],
  [0xac00, 0xd7a3],
  [0xf900, 0xfaff],
  [0xfe10, 0xfe19],
  [0xfe30, 0xfe6f],
  [0xff00, 0xff60],
  [0xffe0, 0xffe6],
  [0x16fe0, 0x16fe4],
  [0x17000, 0x18aff],
  [0x1b000, 0x1b2ff],
  [0x1f200, 0x1f251],
  [0x20000, 0x2fffd],
  [0x30000, 0x3fffd]
]

const EMOJI_PRESENTATION = /\p{Emoji_Presentation}/u
const PICTOGRAPHIC = /\p{Extended_Pictographic}/u
const ZERO_WIDTH = /^[\p{Mn}\p{Me}\p{Cf}]/u
const REGIONAL_INDICATOR = /\p{Regional_Indicator}/u
const PLAIN_ASCII = /^[\x20-\x7e]*$/

let segmenter: Intl.Segmenter | null = null

export function graphemes(text: string): string[] {
  if (PLAIN_ASCII.test(text)) {
    return text.split('')
  }
  segmenter ??= new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  return Array.from(segmenter.segment(text), (part) => part.segment)
}

function isWideCodePoint(code: number): boolean {
  for (const [start, end] of WIDE_RANGES) {
    if (code < start) {
      return false
    }
    if (code <= end) {
      return true
    }
  }
  return false
}

export function graphemeWidth(grapheme: string): 0 | 1 | 2 {
  const code = grapheme.codePointAt(0) ?? 0
  if (code >= 0x20 && code < 0x7f) {
    return 1
  }
  if (code < 0x20 || (code >= 0x7f && code < 0xa0) || ZERO_WIDTH.test(grapheme)) {
    return 0
  }
  if (isWideCodePoint(code) || EMOJI_PRESENTATION.test(grapheme)) {
    return 2
  }
  // A text-default pictograph with VS16, a ZWJ sequence or a flag renders as emoji.
  if (
    (PICTOGRAPHIC.test(grapheme) && (grapheme.includes('\uFE0F') || grapheme.includes('\u200D'))) ||
    (REGIONAL_INDICATOR.test(grapheme) && grapheme.length > 2)
  ) {
    return 2
  }
  return 1
}

export function textWidth(text: string): number {
  if (PLAIN_ASCII.test(text)) {
    return text.length
  }
  let width = 0
  for (const grapheme of graphemes(text)) {
    width += graphemeWidth(grapheme)
  }
  return width
}

/** Cuts `text` to at most `width` cells, ending in `ellipsis` when anything was cut. */
export function truncateToWidth(text: string, width: number, ellipsis = '…'): string {
  if (width <= 0) {
    return ''
  }
  if (textWidth(text) <= width) {
    return text
  }
  const room = width - textWidth(ellipsis)
  let used = 0
  let out = ''
  for (const grapheme of graphemes(text)) {
    const cell = graphemeWidth(grapheme)
    if (used + cell > room) {
      break
    }
    out += grapheme
    used += cell
  }
  return room >= 0 ? out + ellipsis : out
}

export function padToWidth(text: string, width: number): string {
  const cut = truncateToWidth(text, width)
  return cut + ' '.repeat(Math.max(0, width - textWidth(cut)))
}

/** Wraps one paragraph to `width` cells, breaking at spaces when it can. */
export function wrapToWidth(text: string, width: number): string[] {
  if (width <= 0) {
    return []
  }
  const lines: string[] = []
  let line = ''
  let lineWidth = 0
  let lastSpace = -1
  for (const grapheme of graphemes(text)) {
    const cell = graphemeWidth(grapheme)
    if (lineWidth + cell > width) {
      if (lastSpace > 0) {
        lines.push(line.slice(0, lastSpace).trimEnd())
        line = line.slice(lastSpace + 1)
      } else {
        lines.push(line)
        line = ''
      }
      lineWidth = textWidth(line)
      lastSpace = -1
    }
    if (grapheme === ' ') {
      lastSpace = line.length
    }
    line += grapheme
    lineWidth += cell
  }
  lines.push(line)
  return lines
}
