// Everything the screen shows besides the data: cursor, panels, dialogs and notices.
import type { TuiFilter } from './tui-visible-rows'

export type TuiFocus = 'tree' | 'preview'

export type TuiChoice = { label: string; detail?: string; value: string }

export type TuiDialog =
  | { kind: 'help'; scroll: number }
  | { kind: 'jump'; query: string; selected: number }
  | { kind: 'confirm'; title: string; message: string[]; onYes: () => void }
  | {
      kind: 'input'
      title: string
      prompt: string
      value: string
      hint?: string
      onSubmit: (value: string) => void
    }
  | {
      kind: 'choose'
      title: string
      choices: TuiChoice[]
      selected: number
      onChoose: (value: string) => void
    }

export type TuiConnection = 'connecting' | 'live' | 'polling' | 'lost'

export type TuiNotice = { text: string; tone: 'info' | 'error'; until: number }

export type TuiState = {
  focus: TuiFocus
  selectedKey: string | null
  /** Rows above the first visible tree row. */
  treeScroll: number
  /** Lines scrolled up from the newest preview line. */
  previewScroll: number
  expanded: Map<string, boolean>
  filter: TuiFilter
  /** On a narrow screen only one panel shows; this one. */
  zoomed: boolean
  dialog: TuiDialog | null
  notice: TuiNotice | null
  connection: TuiConnection
  hostLabel: string
}

export function initialTuiState(hostLabel: string): TuiState {
  return {
    focus: 'tree',
    selectedKey: null,
    treeScroll: 0,
    previewScroll: 0,
    expanded: new Map(),
    filter: 'all',
    zoomed: false,
    dialog: null,
    notice: null,
    connection: 'connecting',
    hostLabel
  }
}
