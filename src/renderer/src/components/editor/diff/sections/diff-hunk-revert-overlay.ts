import type { editor as monacoEditor } from 'monaco-editor'
import { diffHunkRevertEdit, type DiffHunkRevertEdit } from './diff-hunk-revert-edit'

/** First modified line a hunk is shown at; a pure deletion sits on the line above its gap. */
function hunkAnchorLine(change: monacoEditor.ILineChange): number {
  return Math.max(1, change.modifiedStartLineNumber)
}

function hunkAtLine(
  changes: readonly monacoEditor.ILineChange[],
  line: number
): monacoEditor.ILineChange | undefined {
  return changes.find((c) =>
    c.modifiedEndLineNumber === 0
      ? line === hunkAnchorLine(c)
      : line >= c.modifiedStartLineNumber && line <= c.modifiedEndLineNumber
  )
}

/** A hover button on each hunk of the modified side; Monaco glyph decorations have no click events. */
export function installDiffHunkRevertOverlay(
  diffEditor: monacoEditor.IStandaloneDiffEditor,
  label: string,
  onRevert: (edit: DiffHunkRevertEdit, modelVersion: number) => void
): () => void {
  const modified = diffEditor.getModifiedEditor()
  const domNode = modified.getDomNode()
  if (!domNode) {
    return () => {}
  }
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'orca-diff-hunk-revert-btn'
  button.title = label
  button.setAttribute('aria-label', label)
  // lucide undo-2
  button.innerHTML =
    '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>'
  button.append(label)
  domNode.appendChild(button)

  // Hunks computed for an older buffer would restore the wrong lines.
  let diffVersion: number | null =
    diffEditor.getLineChanges() === null
      ? null
      : (modified.getModel()?.getAlternativeVersionId() ?? null)
  let hovered: monacoEditor.ILineChange | undefined
  const hide = (): void => {
    hovered = undefined
    button.style.display = 'none'
  }
  const place = (): void => {
    if (!hovered) {
      return
    }
    const line = hunkAnchorLine(hovered)
    button.style.top = `${modified.getTopForLineNumber(line) - modified.getScrollTop()}px`
    button.style.display = 'flex'
  }
  hide()

  const disposables = [
    diffEditor.onDidUpdateDiff(() => {
      diffVersion = modified.getModel()?.getAlternativeVersionId() ?? null
      hide()
    }),
    modified.onMouseMove((e) => {
      if (
        e.event.browserEvent.target instanceof Node &&
        button.contains(e.event.browserEvent.target)
      ) {
        return
      }
      const line = e.target.position?.lineNumber
      const current = modified.getModel()?.getAlternativeVersionId()
      hovered =
        line === undefined || current !== diffVersion
          ? undefined
          : hunkAtLine(diffEditor.getLineChanges() ?? [], line)
      if (hovered) {
        place()
      } else {
        hide()
      }
    }),
    modified.onDidScrollChange(place)
  ]
  const onLeave = (event: MouseEvent): void => {
    if (!(event.relatedTarget instanceof Node && domNode.contains(event.relatedTarget))) {
      hide()
    }
  }
  domNode.addEventListener('mouseleave', onLeave)

  const onClick = (event: MouseEvent): void => {
    event.preventDefault()
    event.stopPropagation()
    const models = diffEditor.getModel()
    const change = hovered
    hide()
    if (!change || !models || models.modified.getAlternativeVersionId() !== diffVersion) {
      return
    }
    const edit = diffHunkRevertEdit(
      models.original.getLinesContent(),
      models.modified.getLinesContent(),
      change,
      models.modified.getEOL()
    )
    if (edit) {
      onRevert(edit, models.modified.getAlternativeVersionId())
    }
  }
  button.addEventListener('click', onClick)

  return () => {
    for (const d of disposables) {
      d.dispose()
    }
    domNode.removeEventListener('mouseleave', onLeave)
    button.removeEventListener('click', onClick)
    button.remove()
  }
}
