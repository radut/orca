import { useCallback, useContext, useLayoutEffect, useRef } from 'react'
import type { editor as monacoEditor } from 'monaco-editor'
import { useTranslate } from '@/i18n/use-translate'
import { basename } from '@/lib/path'
import { ConfirmationDialogContext } from '@/components/dismiss/confirmation/confirmation-dialog-context'
import type { DiffSection } from './diff-section-types'
import { installDiffHunkRevertOverlay } from './diff-hunk-revert-overlay'

/** Revert one hunk in the buffer, then save it through the section's guarded write. */
export function useDiffHunkRevert(
  section: DiffSection,
  index: number,
  handleSectionSaveRef: { readonly current: (index: number) => Promise<void> }
): (diffEditor: monacoEditor.IStandaloneDiffEditor) => () => void {
  const t = useTranslate()
  const confirm = useContext(ConfirmationDialogContext)
  const latest = useRef({ section, index, confirm, t })
  useLayoutEffect(() => {
    latest.current = { section, index, confirm, t }
  })

  return useCallback(
    (diffEditor) =>
      installDiffHunkRevertOverlay(
        diffEditor,
        latest.current.t('auto.components.editor.diff.hunkRevert.action', 'Revert hunk'),
        (edit, modelVersion) => {
          void (async () => {
            const { section, index, confirm, t } = latest.current
            // Saving the revert also writes the file's other unsaved edits.
            if (section.dirty) {
              const confirmed =
                confirm &&
                (await confirm({
                  title: t(
                    'auto.components.editor.diff.hunkRevert.confirm.title',
                    'Revert hunk and save {{name}}?',
                    { name: basename(section.path) }
                  ),
                  description: t(
                    'auto.components.editor.diff.hunkRevert.confirm.description',
                    'This file has unsaved edits. Reverting the hunk saves the file, including those edits.'
                  ),
                  confirmLabel: t(
                    'auto.components.editor.diff.hunkRevert.confirm.action',
                    'Revert and save'
                  )
                }))
              if (!confirmed) {
                return
              }
            }
            const modified = diffEditor.getModifiedEditor()
            if (modified.getModel()?.getAlternativeVersionId() !== modelVersion) {
              return
            }
            modified.pushUndoStop()
            modified.executeEdits('orca-diff-hunk-revert', [{ range: edit, text: edit.text }])
            modified.pushUndoStop()
            await handleSectionSaveRef.current(index)
          })()
        }
      ),
    [handleSectionSaveRef]
  )
}
