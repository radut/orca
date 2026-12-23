import type { editor as monacoEditor } from 'monaco-editor'

export type DiffHunkLineChange = Pick<
  monacoEditor.ILineChange,
  | 'originalStartLineNumber'
  | 'originalEndLineNumber'
  | 'modifiedStartLineNumber'
  | 'modifiedEndLineNumber'
>

export type DiffHunkRevertEdit = {
  startLineNumber: number
  startColumn: number
  endLineNumber: number
  endColumn: number
  text: string
}

/** 0-based half-open line span; Monaco reports an empty side as (line before it, 0). */
function lineSpan(start: number, end: number): [number, number] {
  return end === 0 ? [start, start] : [start - 1, end]
}

/** The modified-model edit that puts one hunk's original lines back, keeping the file's final-newline state right at EOF. */
export function diffHunkRevertEdit(
  originalLines: readonly string[],
  modifiedLines: readonly string[],
  change: DiffHunkLineChange,
  eol: string
): DiffHunkRevertEdit | null {
  const [oa, ob] = lineSpan(change.originalStartLineNumber, change.originalEndLineNumber)
  const [ma, mb] = lineSpan(change.modifiedStartLineNumber, change.modifiedEndLineNumber)
  const count = modifiedLines.length
  if ((oa === ob && ma === mb) || mb > count || ob > originalLines.length) {
    return null
  }
  const restored = originalLines.slice(oa, ob).join(eol)
  const endOf = (line: number): number => modifiedLines[line - 1].length + 1
  const span = (sl: number, sc: number, el: number, ec: number, text: string) => ({
    startLineNumber: sl,
    startColumn: sc,
    endLineNumber: el,
    endColumn: ec,
    text
  })
  if (ma < mb && oa < ob) {
    return span(ma + 1, 1, mb, endOf(mb), restored)
  }
  if (ma === mb) {
    return ma < count
      ? span(ma + 1, 1, ma + 1, 1, restored + eol)
      : span(count, endOf(count), count, endOf(count), eol + restored)
  }
  if (mb < count) {
    return span(ma + 1, 1, mb + 1, 1, '')
  }
  return ma > 0 ? span(ma, endOf(ma), mb, endOf(mb), '') : span(1, 1, mb, endOf(mb), '')
}
