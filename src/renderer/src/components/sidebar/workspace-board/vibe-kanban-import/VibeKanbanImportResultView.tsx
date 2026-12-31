import React from 'react'
import { DialogDisclosure } from '@/components/ui/dialog-parts'
import { useTranslate } from '@/i18n/use-translate'
import type { VibeKanbanImportResult } from '../../../../../../shared/vibe-kanban-import/vibe-kanban-import-result'

export function VibeKanbanImportResultView({
  result
}: {
  result: VibeKanbanImportResult
}): React.JSX.Element {
  const t = useTranslate()
  const lines = [
    t(
      'vibeKanbanImport.result.repos',
      'Projects added: {{added}}. Already in Orca: {{existing}}.',
      {
        added: result.reposAdded,
        existing: result.reposExisting
      }
    ),
    t('vibeKanbanImport.result.scripts', '{{count}} setup scripts saved', {
      count: result.scriptsImported,
      defaultValue_one: '1 setup script saved'
    }),
    t(
      'vibeKanbanImport.result.workspaces',
      'Worktrees shown: {{shown}}. Cards filled in: {{cards}}.',
      {
        shown: result.workspacesShown,
        cards: result.cardsUpdated
      }
    )
  ]
  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col gap-1 text-[13px] text-foreground">
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {result.unstartedTasks > 0 ? (
        <p className="text-[12px] text-muted-foreground">
          {t(
            'vibeKanbanImport.tasks.unstarted',
            '{{count}} tasks were never started. Orca cards are workspaces, so they stay in Vibe Kanban.',
            {
              count: result.unstartedTasks,
              defaultValue_one:
                '1 task was never started. Orca cards are workspaces, so it stays in Vibe Kanban.'
            }
          )}
        </p>
      ) : null}
      {result.failures.length > 0 ? (
        <DialogDisclosure
          variant="code"
          status="warning"
          label={t('vibeKanbanImport.result.failures', '{{count}} items could not be imported', {
            count: result.failures.length,
            defaultValue_one: '1 item could not be imported'
          })}
        >
          {result.failures.map((failure) => (
            <div key={`${failure.path}:${failure.message}`}>
              {failure.path}: {failure.message}
            </div>
          ))}
        </DialogDisclosure>
      ) : null}
    </div>
  )
}
