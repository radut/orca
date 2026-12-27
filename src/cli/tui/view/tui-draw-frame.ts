// Composes one full frame from the state; the frame writer then sends only what changed.
import { CellGrid } from '../render/tui-cell-grid'
import type { TuiTheme } from '../render/tui-theme'
import { cleanLine } from '../render/tui-text-sanitize'
import type { TuiState } from '../model/tui-state'
import type { TuiNode, TuiTree } from '../model/tui-tree'
import type { TuiRow } from '../model/tui-visible-rows'
import type { FuzzyMatch, JumpCandidate } from '../model/tui-fuzzy'
import type { TuiPreviewContent } from '../data/tui-preview-source'
import { projectPreviewLines, workspacePreviewLines } from '../data/tui-preview-lines'
import { computeLayout, MIN_COLUMNS, MIN_ROWS, type TuiLayout } from './tui-layout'
import { drawPanelFrame, drawPreview, drawTreeRows, type PreviewView } from './tui-draw-panels'
import { drawHintLine, drawKeyBar, drawTooSmall, drawTopBar } from './tui-draw-chrome'
import { drawDialog } from './tui-draw-dialogs'
import { keyBarSlots } from './tui-key-bar'

export type FrameInput = {
  cols: number
  rows: number
  state: TuiState
  tree: TuiTree
  visible: TuiRow[]
  selected: TuiNode | null
  preview: TuiPreviewContent | null
  jumpResults: (JumpCandidate & FuzzyMatch)[]
  waitingCount: number
  loaded: boolean
}

export type FrameOutput = {
  grid: CellGrid
  layout: TuiLayout
  treeHeight: number
  previewOverflow: number
}

function previewView(input: FrameInput): { title: string; view: PreviewView } {
  const { selected, preview, tree } = input
  if (!selected) {
    const empty = !input.loaded
      ? 'Loading…'
      : tree.nodes.size > 0
        ? `Nothing is ${input.state.filter === 'waiting' ? 'waiting for you' : input.state.filter} right now. Press f for the next filter.`
        : 'No projects on this host yet. Add one in Orca, or with `orca repo add`.'
    return {
      title: 'Preview',
      view: { lines: [{ text: empty, tone: 'muted' }], wrap: true, anchor: 'top' }
    }
  }
  if (selected.kind === 'project') {
    return {
      title: selected.label,
      view: { lines: projectPreviewLines(tree, selected), wrap: true, anchor: 'top' }
    }
  }
  if (selected.kind === 'workspace') {
    return {
      title: selected.label,
      view: { lines: workspacePreviewLines(tree, selected), wrap: true, anchor: 'top' }
    }
  }
  const current = preview?.key === selected.key ? preview : null
  const banner = current?.error
    ? { text: `Could not read it: ${current.error}`, error: true }
    : current?.loading
      ? { text: 'Reading…', error: false }
      : current?.note
        ? { text: current.note, error: false }
        : selected.status === 'waiting'
          ? {
              text: 'Waits for you: answer in Orca or on your phone, or press Enter to open it.',
              error: false
            }
          : undefined
  return {
    title: `${selected.label} (${selected.kind})`,
    view: {
      lines: current?.lines ?? [],
      wrap: current?.wrap ?? selected.kind === 'chat',
      anchor: 'bottom',
      ...(banner ? { banner } : {})
    }
  }
}

function hintFor(selected: TuiNode | null, tree: TuiTree): string {
  if (!selected) {
    return ' ? help · / jump · q quit'
  }
  if (selected.kind === 'project') {
    return ` ${cleanLine(selected.project.path)}`
  }
  if (selected.kind === 'workspace') {
    return ` ${cleanLine(selected.worktree.path)}`
  }
  const workspace = tree.nodes.get(selected.workspaceKey)
  return ` ${workspace?.label ?? ''} › ${selected.label} · Enter opens it`
}

export function drawFrame(input: FrameInput, theme: TuiTheme): FrameOutput {
  const { state } = input
  const grid = new CellGrid(input.cols, input.rows, theme.caps.unicode)
  const layout = computeLayout(input.cols, input.rows, state.focus, state.zoomed)
  if (layout.kind === 'too-small') {
    drawTooSmall(grid, input.cols, input.rows, MIN_COLUMNS, MIN_ROWS)
    return { grid, layout, treeHeight: 0, previewOverflow: 0 }
  }
  drawTopBar(
    grid,
    layout.topBar,
    {
      host: state.hostLabel,
      connection: state.connection,
      filter: state.filter,
      waiting: input.waitingCount
    },
    theme
  )
  let treeHeight = 0
  if (layout.tree) {
    const title = state.filter === 'all' ? 'Workspaces' : `Workspaces: ${state.filter}`
    const inner = drawPanelFrame(grid, layout.tree, title, state.focus === 'tree', theme)
    treeHeight = inner.height
    drawTreeRows(
      grid,
      inner,
      input.visible,
      state.treeScroll,
      state.selectedKey,
      state.focus === 'tree',
      theme
    )
  }
  let previewOverflow = 0
  if (layout.preview) {
    const { title, view } = previewView(input)
    const inner = drawPanelFrame(grid, layout.preview, title, state.focus === 'preview', theme)
    previewOverflow = drawPreview(grid, inner, view, state.previewScroll, theme)
  }
  drawHintLine(grid, layout.hintLine, state.notice, hintFor(input.selected, input.tree), theme)
  drawKeyBar(grid, layout.keyBar, keyBarSlots(state, input.tree, input.selected), theme)
  if (state.dialog) {
    drawDialog(grid, state.dialog, theme, input.jumpResults)
  }
  return { grid, layout, treeHeight, previewOverflow }
}
