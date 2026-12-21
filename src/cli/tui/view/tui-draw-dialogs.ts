// Centered dialogs: help, jump, confirm, text input and a pick list.
import type { CellGrid, Rect } from '../render/tui-cell-grid'
import type { TuiTheme } from '../render/tui-theme'
import { graphemes, textWidth, truncateToWidth, wrapToWidth } from '../render/tui-text-width'
import type { TuiDialog } from '../model/tui-state'
import type { FuzzyMatch, JumpCandidate } from '../model/tui-fuzzy'
import { HELP_LINES } from './tui-key-bar'

function dialogRect(grid: CellGrid, width: number, height: number): Rect {
  const w = Math.min(grid.cols - 2, width)
  const h = Math.min(grid.rows - 2, height)
  return {
    x: Math.floor((grid.cols - w) / 2),
    y: Math.floor((grid.rows - h) / 2),
    width: w,
    height: h
  }
}

function frame(grid: CellGrid, rect: Rect, title: string, theme: TuiTheme): Rect {
  grid.paint(rect, theme.dialog)
  grid.box(rect, theme.box, theme.dialog)
  const label = truncateToWidth(` ${title} `, rect.width - 4)
  grid.text(
    rect.x + Math.floor((rect.width - textWidth(label)) / 2),
    rect.y,
    label,
    theme.dialogTitle
  )
  return { x: rect.x + 2, y: rect.y + 1, width: rect.width - 4, height: rect.height - 2 }
}

/** The input's tail when it is wider than the field, with a block cursor after it. */
function drawInput(
  grid: CellGrid,
  x: number,
  y: number,
  width: number,
  value: string,
  theme: TuiTheme
): void {
  grid.paint({ x, y, width, height: 1 }, theme.dialogInput)
  const parts = graphemes(value)
  let shown = ''
  for (let index = parts.length - 1; index >= 0; index -= 1) {
    const next = (parts[index] ?? '') + shown
    if (textWidth(next) > width - 1) {
      break
    }
    shown = next
  }
  const used = grid.text(x, y, shown, theme.dialogInput, width - 1)
  grid.setStyle(x + used, y, 1, theme.caps.color ? theme.cursor : theme.dialogCursor)
}

function drawMatch(
  grid: CellGrid,
  x: number,
  y: number,
  width: number,
  candidate: JumpCandidate & FuzzyMatch,
  style: number,
  matchStyle: number
): void {
  const text = truncateToWidth(candidate.text, width)
  const used = grid.text(x, y, text, style, width)
  // Highlight only when indexes line up with what is drawn (lower-casing kept the length).
  if (candidate.text.toLowerCase().length !== candidate.text.length || used === 0) {
    return
  }
  const prefix = (index: number) => textWidth(candidate.text.slice(0, index))
  for (const position of candidate.positions) {
    const column = prefix(position)
    if (column < used) {
      grid.setStyle(x + column, y, 1, matchStyle)
    }
  }
}

export function drawDialog(
  grid: CellGrid,
  dialog: TuiDialog,
  theme: TuiTheme,
  jumpResults: (JumpCandidate & FuzzyMatch)[]
): void {
  switch (dialog.kind) {
    case 'help': {
      const inner = frame(grid, dialogRect(grid, 84, HELP_LINES.length + 2), 'Help', theme)
      const top = Math.min(dialog.scroll, Math.max(0, HELP_LINES.length - inner.height))
      for (let line = 0; line < inner.height; line += 1) {
        grid.text(inner.x, inner.y + line, HELP_LINES[top + line] ?? '', theme.dialog, inner.width)
      }
      return
    }
    case 'jump': {
      const inner = frame(grid, dialogRect(grid, 72, 18), 'Jump to', theme)
      drawInput(grid, inner.x, inner.y, inner.width, dialog.query, theme)
      const listHeight = inner.height - 2
      jumpResults.slice(0, listHeight).forEach((candidate, index) => {
        const selected = index === dialog.selected
        const y = inner.y + 2 + index
        const style = selected ? theme.cursor : theme.dialog
        grid.paint({ x: inner.x, y, width: inner.width, height: 1 }, style)
        drawMatch(grid, inner.x, y, inner.width, candidate, style, selected ? style : theme.match)
      })
      if (jumpResults.length === 0) {
        grid.text(inner.x, inner.y + 2, 'No match.', theme.dialog, inner.width)
      }
      return
    }
    case 'confirm': {
      const body = dialog.message.flatMap((line) => wrapToWidth(line, 52))
      const inner = frame(grid, dialogRect(grid, 58, body.length + 4), dialog.title, theme)
      body.forEach((line, index) =>
        grid.text(inner.x, inner.y + index, line, theme.dialog, inner.width)
      )
      grid.text(
        inner.x,
        inner.y + inner.height - 1,
        '[y] Yes    [n] No',
        theme.dialogTitle,
        inner.width
      )
      return
    }
    case 'input': {
      const hint = dialog.hint ? wrapToWidth(dialog.hint, 60) : []
      const inner = frame(grid, dialogRect(grid, 66, 5 + hint.length), dialog.title, theme)
      grid.text(inner.x, inner.y, truncateToWidth(dialog.prompt, inner.width), theme.dialog)
      drawInput(grid, inner.x, inner.y + 1, inner.width, dialog.value, theme)
      hint.forEach((line, index) =>
        grid.text(inner.x, inner.y + 3 + index, line, theme.dialog, inner.width)
      )
      return
    }
    case 'choose': {
      const inner = frame(
        grid,
        dialogRect(grid, 50, Math.min(16, dialog.choices.length + 2)),
        dialog.title,
        theme
      )
      const top = Math.max(0, dialog.selected - inner.height + 1)
      dialog.choices.slice(top, top + inner.height).forEach((choice, index) => {
        const selected = top + index === dialog.selected
        const style = selected ? theme.cursor : theme.dialog
        grid.paint({ x: inner.x, y: inner.y + index, width: inner.width, height: 1 }, style)
        grid.text(inner.x, inner.y + index, choice.label, style, inner.width)
      })
    }
  }
}
