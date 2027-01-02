// Names, titles, screens and chat text come from other programs; none may move the cursor or recolor.
import { terminalSafe } from '../../../shared/terminal/output/terminal-safe-text'

// Bidi overrides and isolates reorder what follows them, so a name could disguise the next column.
const BIDI_CONTROLS = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g

export function cleanBlock(value: string | null | undefined): string {
  if (!value) {
    return ''
  }
  return terminalSafe(value.replace(/\r\n?/g, '\n')).replace(BIDI_CONTROLS, '').replace(/\t/g, '  ')
}

/** One display line: line breaks become spaces so a value cannot spoof a row of its own. */
export function cleanLine(value: string | null | undefined): string {
  return cleanBlock(value).replace(/\n+/g, ' ').trim()
}

export function cleanLines(value: string | null | undefined): string[] {
  return cleanBlock(value).split('\n')
}

/** A screen row keeps its leading spaces; only what could move the cursor goes. */
export function cleanRow(value: string | null | undefined): string {
  return cleanBlock(value).replace(/\n/g, ' ')
}

/** A branch as people say it: `refs/heads/fix` is `fix`. */
export function cleanBranch(value: string | null | undefined): string {
  return cleanLine(value).replace(/^refs\/heads\//, '')
}
