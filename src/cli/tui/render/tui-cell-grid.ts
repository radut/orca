// One frame as cells. A wide grapheme owns its cell and blanks the next, which stays empty ('').
import { graphemes, graphemeWidth } from './tui-text-width'
import { PLAIN_STYLE, type BoxChars, type CellStyle } from './tui-theme'

export type Rect = { x: number; y: number; width: number; height: number }

// Without a UTF-8 locale, other glyphs would print as mojibake, so they become ASCII.
const ASCII_STAND_INS: Record<string, string> = { '…': '.', '·': '-', '›': '>', '–': '-', '—': '-' }

function asciiOnly(text: string): string {
  return /^[\x20-\x7e]*$/.test(text)
    ? text
    : Array.from(text, (char) =>
        /[\x20-\x7e]/.test(char) ? char : (ASCII_STAND_INS[char] ?? '?')
      ).join('')
}

export class CellGrid {
  readonly chars: string[]
  readonly styles: Int32Array

  constructor(
    readonly cols: number,
    readonly rows: number,
    private readonly unicode = true
  ) {
    this.chars = Array.from({ length: cols * rows }, () => ' ')
    this.styles = new Int32Array(cols * rows).fill(PLAIN_STYLE)
  }

  paint(rect: Rect, style: CellStyle, char = ' '): void {
    const right = Math.min(this.cols, rect.x + rect.width)
    const bottom = Math.min(this.rows, rect.y + rect.height)
    for (let y = Math.max(0, rect.y); y < bottom; y += 1) {
      for (let x = Math.max(0, rect.x); x < right; x += 1) {
        this.chars[y * this.cols + x] = char
        this.styles[y * this.cols + x] = style
      }
    }
  }

  /** Writes clean text at (x, y), clipped to `maxWidth` cells; returns the cells used. */
  text(x: number, y: number, text: string, style: CellStyle, maxWidth = this.cols - x): number {
    if (y < 0 || y >= this.rows || maxWidth <= 0) {
      return 0
    }
    const limit = Math.min(this.cols, x + maxWidth)
    let column = x
    for (const grapheme of graphemes(this.unicode ? text : asciiOnly(text))) {
      const width = graphemeWidth(grapheme)
      if (width === 0) {
        continue
      }
      if (column + width > limit) {
        // Half a wide glyph never shows; pad its first cell instead.
        if (width === 2 && column < limit) {
          this.put(column, y, ' ', style)
          column += 1
        }
        break
      }
      this.put(column, y, grapheme, style)
      if (width === 2) {
        this.put(column + 1, y, '', style)
      }
      column += width
    }
    return column - x
  }

  setStyle(x: number, y: number, width: number, style: CellStyle): void {
    if (y < 0 || y >= this.rows) {
      return
    }
    for (let column = Math.max(0, x); column < Math.min(this.cols, x + width); column += 1) {
      this.styles[y * this.cols + column] = style
    }
  }

  box(rect: Rect, chars: BoxChars, style: CellStyle): void {
    if (rect.width < 2 || rect.height < 2) {
      return
    }
    const right = rect.x + rect.width - 1
    const bottom = rect.y + rect.height - 1
    for (let x = rect.x + 1; x < right; x += 1) {
      this.put(x, rect.y, chars.h, style)
      this.put(x, bottom, chars.h, style)
    }
    for (let y = rect.y + 1; y < bottom; y += 1) {
      this.put(rect.x, y, chars.v, style)
      this.put(right, y, chars.v, style)
    }
    this.put(rect.x, rect.y, chars.tl, style)
    this.put(right, rect.y, chars.tr, style)
    this.put(rect.x, bottom, chars.bl, style)
    this.put(right, bottom, chars.br, style)
  }

  private put(x: number, y: number, char: string, style: CellStyle): void {
    if (x < 0 || y < 0 || x >= this.cols || y >= this.rows) {
      return
    }
    const index = y * this.cols + x
    // Overwriting the tail of a wide glyph orphans its head; blank the head too.
    if (this.chars[index] === '' && char !== '' && x > 0) {
      this.chars[index - 1] = ' '
    }
    // Overwriting a wide head leaves its tail; a wide write puts the tail back right after.
    if (char !== '' && x + 1 < this.cols && this.chars[index + 1] === '') {
      this.chars[index + 1] = ' '
    }
    this.chars[index] = char
    this.styles[index] = style
  }
}
