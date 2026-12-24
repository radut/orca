// The two panels: the tree on the left and the preview of its cursor row on the right.
import type { CellGrid, Rect } from '../render/tui-cell-grid'
import type { CellStyle, TuiTheme } from '../render/tui-theme'
import { textWidth, truncateToWidth, wrapToWidth } from '../render/tui-text-width'
import { cleanBranch, cleanLine } from '../render/tui-text-sanitize'
import type { TuiRow } from '../model/tui-visible-rows'
import type { TuiNode } from '../model/tui-tree'
import type { PreviewLine, PreviewTone } from '../data/tui-preview-lines'

export function drawPanelFrame(
  grid: CellGrid,
  rect: Rect,
  title: string,
  active: boolean,
  theme: TuiTheme
): Rect {
  grid.paint(rect, theme.panel)
  grid.box(rect, theme.box, theme.panelBorder)
  const label = truncateToWidth(` ${title} `, Math.max(0, rect.width - 4))
  const x = rect.x + Math.max(1, Math.floor((rect.width - textWidth(label)) / 2))
  grid.text(x, rect.y, label, active ? theme.panelTitleActive : theme.panelTitle)
  return { x: rect.x + 1, y: rect.y + 1, width: rect.width - 2, height: rect.height - 2 }
}

function rowMeta(node: TuiNode): string {
  if (node.kind === 'workspace') {
    const branch = cleanBranch(node.worktree.branch)
    const pr = node.worktree.linkedPR ? `#${node.worktree.linkedPR.number}` : ''
    return [branch && branch !== node.label ? branch : '', pr].filter(Boolean).join(' ')
  }
  if (node.kind === 'terminal') {
    return node.agent?.agentType ? cleanLine(node.agent.agentType) : ''
  }
  if (node.kind === 'chat') {
    return node.chat.row.agentType ? `chat ${cleanLine(node.chat.row.agentType)}` : 'chat'
  }
  return ''
}

export function drawTreeRows(
  grid: CellGrid,
  inner: Rect,
  rows: TuiRow[],
  scroll: number,
  selectedKey: string | null,
  active: boolean,
  theme: TuiTheme
): void {
  for (let line = 0; line < inner.height; line += 1) {
    const row = rows[scroll + line]
    if (!row) {
      break
    }
    const y = inner.y + line
    const selected = row.key === selectedKey
    const base = selected ? (active ? theme.cursor : theme.cursorInactive) : theme.panel
    grid.paint({ x: inner.x, y, width: inner.width, height: 1 }, base)
    const indent = '  '.repeat(row.depth)
    const expander = row.expandable
      ? row.expanded
        ? theme.glyph.expanded
        : theme.glyph.collapsed
      : theme.glyph.leaf
    let x = inner.x + grid.text(inner.x, y, `${indent}${expander} `, base, inner.width)
    const statusStyle = selected ? base : theme.status[row.node.status]
    x += grid.text(
      x,
      y,
      `${theme.glyph.status[row.node.status]} `,
      statusStyle,
      inner.x + inner.width - x
    )
    const room = inner.x + inner.width - x
    const meta = rowMeta(row.node)
    const metaWidth = meta && room > 16 ? Math.min(textWidth(meta), Math.floor(room / 2)) : 0
    const labelStyle = selected ? base : row.node.kind === 'project' ? theme.heading : theme.panel
    grid.text(
      x,
      y,
      truncateToWidth(row.node.label, room - (metaWidth ? metaWidth + 1 : 0)),
      labelStyle
    )
    if (metaWidth) {
      const shown = truncateToWidth(meta, metaWidth)
      grid.text(inner.x + inner.width - textWidth(shown), y, shown, selected ? base : theme.muted)
    }
  }
}

function toneStyle(tone: PreviewTone, theme: TuiTheme): CellStyle {
  switch (tone) {
    case 'heading':
    case 'role':
      return theme.heading
    case 'muted':
      return theme.muted
    case 'normal':
      return theme.panel
    case 'waiting':
    case 'working':
    case 'done':
    case 'idle':
      return theme.status[tone]
  }
}

export type PreviewView = {
  lines: PreviewLine[]
  wrap: boolean
  /** Bottom: newest last, like a terminal; top: a summary read from its first line. */
  anchor: 'top' | 'bottom'
  banner?: { text: string; error: boolean }
}

/** Draws the preview; returns how many lines lie beyond the panel, for scroll limits. */
export function drawPreview(
  grid: CellGrid,
  inner: Rect,
  view: PreviewView,
  scroll: number,
  theme: TuiTheme
): number {
  let top = inner.y
  let height = inner.height
  if (view.banner && height > 2) {
    grid.text(
      inner.x,
      top,
      truncateToWidth(cleanLine(view.banner.text), inner.width),
      view.banner.error ? theme.error : theme.muted
    )
    top += 1
    height -= 1
  }
  const visual: PreviewLine[] = []
  for (const line of view.lines) {
    if (!view.wrap) {
      visual.push(line)
      continue
    }
    for (const part of wrapToWidth(line.text, inner.width)) {
      visual.push({ text: part, tone: line.tone })
    }
  }
  if (view.anchor === 'bottom') {
    while (visual.length > 0 && !visual.at(-1)?.text.trim()) {
      visual.pop()
    }
  }
  const overflow = Math.max(0, visual.length - height)
  const offset = Math.min(scroll, overflow)
  const start = view.anchor === 'bottom' ? overflow - offset : offset
  for (let line = 0; line < height; line += 1) {
    const entry = visual[start + line]
    if (entry) {
      grid.text(inner.x, top + line, entry.text, toneStyle(entry.tone, theme), inner.width)
    }
  }
  return overflow
}
