// Turns a frame into the fewest bytes against the last one sent, so a slow SSH link stays smooth.
import type { CellGrid } from './tui-cell-grid'
import { sgr, type CellStyle, type TuiCapabilities } from './tui-theme'

// Terminals that know mode 2026 paint the frame at once; others ignore it.
const SYNC_START = '\x1b[?2026h'
const SYNC_END = '\x1b[?2026l'

export class FrameWriter {
  private previous: CellGrid | null = null

  constructor(
    private readonly write: (data: string) => void,
    private readonly caps: TuiCapabilities
  ) {}

  /** The next frame repaints every cell: after resize, resume or another program's output. */
  invalidate(): void {
    this.previous = null
  }

  draw(next: CellGrid): void {
    const previous =
      this.previous && this.previous.cols === next.cols && this.previous.rows === next.rows
        ? this.previous
        : null
    let out = previous ? '' : '\x1b[0m\x1b[2J'
    let style: CellStyle | null = null
    let cursorX = -1
    let cursorY = -1
    for (let y = 0; y < next.rows; y += 1) {
      for (let x = 0; x < next.cols; x += 1) {
        const index = y * next.cols + x
        const char = next.chars[index] ?? ' '
        if (char === '') {
          continue
        }
        const wideTail = x + 1 < next.cols && next.chars[index + 1] === ''
        if (
          previous &&
          previous.chars[index] === char &&
          previous.styles[index] === next.styles[index] &&
          (!wideTail || previous.chars[index + 1] === '')
        ) {
          continue
        }
        if (cursorX !== x || cursorY !== y) {
          out += `\x1b[${y + 1};${x + 1}H`
        }
        const cellStyle = next.styles[index] ?? 0
        if (cellStyle !== style) {
          out += sgr(cellStyle, this.caps)
          style = cellStyle
        }
        out += char
        // A terminal that measures a glyph differently must not shift the rest of the row.
        cursorX = wideTail || char.length > 1 ? -1 : x + 1
        cursorY = y
      }
    }
    this.previous = next
    if (out) {
      this.write(`${SYNC_START}${out}\x1b[0m${SYNC_END}`)
    }
  }
}
