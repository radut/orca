// The top bar (host, connection, filter), the hint line and the function-key bar.
import type { CellGrid, Rect } from '../render/tui-cell-grid'
import { PLAIN_STYLE, type TuiTheme } from '../render/tui-theme'
import { textWidth, truncateToWidth } from '../render/tui-text-width'
import type { TuiConnection, TuiNotice } from '../model/tui-state'
import type { TuiFilter } from '../model/tui-visible-rows'
import type { KeySlot } from './tui-key-bar'

const CONNECTION_TEXT: Record<TuiConnection, string> = {
  connecting: 'connecting…',
  live: 'live',
  polling: 'refreshing every 10 s',
  lost: 'connection lost, reconnecting…'
}

export function drawTopBar(
  grid: CellGrid,
  rect: Rect,
  info: { host: string; connection: TuiConnection; filter: TuiFilter; waiting: number },
  theme: TuiTheme
): void {
  grid.paint(rect, theme.topBar)
  const left = ` Orca · ${info.host} · ${CONNECTION_TEXT[info.connection]}`
  const right = [
    info.waiting > 0 ? `${info.waiting} waiting for you` : '',
    info.filter === 'all' ? '' : `filter: ${info.filter}`
  ]
    .filter(Boolean)
    .join(' · ')
  const rightText = right ? `${right} ` : ''
  const room = rect.width - textWidth(rightText) - 1
  grid.text(
    rect.x,
    rect.y,
    truncateToWidth(left, room),
    info.connection === 'lost' ? theme.error : theme.topBar
  )
  if (rightText) {
    grid.text(rect.x + rect.width - textWidth(rightText), rect.y, rightText, theme.topBar)
  }
}

export function drawHintLine(
  grid: CellGrid,
  rect: Rect,
  notice: TuiNotice | null,
  hint: string,
  theme: TuiTheme
): void {
  grid.paint(rect, PLAIN_STYLE)
  if (notice) {
    grid.text(
      rect.x,
      rect.y,
      truncateToWidth(` ${notice.text}`, rect.width),
      notice.tone === 'error' ? theme.error : theme.notice
    )
    return
  }
  grid.text(rect.x, rect.y, truncateToWidth(hint, rect.width), PLAIN_STYLE)
}

/** F-keys share the width evenly; a narrow bar keeps the number and as much label as fits. */
export function drawKeyBar(grid: CellGrid, rect: Rect, slots: KeySlot[], theme: TuiTheme): void {
  grid.paint(rect, theme.barLabel)
  if (slots.length === 0) {
    return
  }
  const slotWidth = Math.floor(rect.width / slots.length)
  let x = rect.x
  slots.forEach((slot, index) => {
    const width = index === slots.length - 1 ? rect.x + rect.width - x : slotWidth
    const used = grid.text(x, rect.y, slot.key, theme.barKey, width)
    grid.text(
      x + used,
      rect.y,
      truncateToWidth(slot.label, Math.max(0, width - used - 1), ''),
      theme.barLabel,
      width - used
    )
    x += width
  })
}

export function drawTooSmall(
  grid: CellGrid,
  cols: number,
  rows: number,
  minCols: number,
  minRows: number
): void {
  const lines = ['Window too small', `need ${minCols}x${minRows}, have ${cols}x${rows}`, 'q quits']
  lines.forEach((line, index) => {
    const y = Math.floor(rows / 2) - 1 + index
    const shown = truncateToWidth(line, cols)
    grid.text(Math.max(0, Math.floor((cols - textWidth(shown)) / 2)), y, shown, PLAIN_STYLE)
  })
}
