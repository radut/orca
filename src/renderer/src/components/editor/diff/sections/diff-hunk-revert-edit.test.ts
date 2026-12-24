import { describe, expect, it } from 'vitest'
import { diffHunkRevertEdit, type DiffHunkLineChange } from './diff-hunk-revert-edit'

function revert(original: string, modified: string, change: DiffHunkLineChange): string {
  const lines = modified.split('\n')
  const edit = diffHunkRevertEdit(original.split('\n'), lines, change, '\n')
  if (!edit) {
    return modified
  }
  const offset = (line: number, column: number): number =>
    lines.slice(0, line - 1).reduce((sum, l) => sum + l.length + 1, 0) + column - 1
  const start = offset(edit.startLineNumber, edit.startColumn)
  const end = offset(edit.endLineNumber, edit.endColumn)
  return modified.slice(0, start) + edit.text + modified.slice(end)
}

const change = (os: number, oe: number, ms: number, me: number): DiffHunkLineChange => ({
  originalStartLineNumber: os,
  originalEndLineNumber: oe,
  modifiedStartLineNumber: ms,
  modifiedEndLineNumber: me
})

describe('diffHunkRevertEdit', () => {
  it('restores only the chosen hunk, including at the file edges', () => {
    const cases: [string, string, DiffHunkLineChange, string][] = [
      ['a\nb\nc\n', 'a\nB\nc\nD\n', change(2, 2, 2, 2), 'a\nb\nc\nD\n'],
      ['a\nb\nc\n', 'a\nB\nc\nD\n', change(3, 0, 4, 4), 'a\nB\nc\n'],
      ['a', 'a\nb', change(1, 0, 2, 2), 'a'],
      ['a\nb', 'a', change(2, 2, 1, 0), 'a\nb'],
      ['a\nb', 'b', change(1, 1, 0, 0), 'a\nb'],
      ['a\n', 'a', change(2, 2, 1, 0), 'a\n'],
      ['a', 'a\n', change(1, 0, 2, 2), 'a'],
      ['x\ny', 'q', change(1, 2, 1, 1), 'x\ny'],
      ['', 'a\nb', change(1, 1, 1, 2), '']
    ]
    for (const [original, modified, hunk, expected] of cases) {
      expect(revert(original, modified, hunk)).toBe(expected)
    }
  })

  it('refuses a hunk that no longer fits the model', () => {
    expect(diffHunkRevertEdit(['a'], ['a'], change(1, 1, 3, 4), '\n')).toBeNull()
  })
})
