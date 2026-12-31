// Where each part goes for a terminal size; below the minimum only a message fits.
import type { Rect } from '../render/tui-cell-grid'
import type { TuiFocus } from '../model/tui-state'

export const MIN_COLUMNS = 40
export const MIN_ROWS = 10
// Below this both panels would be too narrow to read, so one shows at a time.
const TWO_PANEL_MIN_COLUMNS = 72

export type TuiLayout =
  | { kind: 'too-small'; cols: number; rows: number }
  | {
      kind: 'panels'
      cols: number
      rows: number
      topBar: Rect
      tree: Rect | null
      preview: Rect | null
      hintLine: Rect
      keyBar: Rect
      /** Whether only one panel shows (narrow screen or zoom). */
      single: boolean
    }

export function computeLayout(
  cols: number,
  rows: number,
  focus: TuiFocus,
  zoomed: boolean
): TuiLayout {
  if (cols < MIN_COLUMNS || rows < MIN_ROWS) {
    return { kind: 'too-small', cols, rows }
  }
  const body: Rect = { x: 0, y: 1, width: cols, height: rows - 3 }
  const base = {
    kind: 'panels' as const,
    cols,
    rows,
    topBar: { x: 0, y: 0, width: cols, height: 1 },
    hintLine: { x: 0, y: rows - 2, width: cols, height: 1 },
    keyBar: { x: 0, y: rows - 1, width: cols, height: 1 }
  }
  if (zoomed || cols < TWO_PANEL_MIN_COLUMNS) {
    return {
      ...base,
      single: true,
      tree: focus === 'tree' ? body : null,
      preview: focus === 'preview' ? body : null
    }
  }
  const treeWidth = Math.max(30, Math.min(64, Math.floor(cols * 0.42)))
  return {
    ...base,
    single: false,
    tree: { ...body, width: treeWidth },
    preview: { ...body, x: treeWidth, width: cols - treeWidth }
  }
}
