import React from 'react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'

export function VibeKanbanImportEmptyBoardNotice({
  onImport
}: {
  onImport: () => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    // The board starts an area selection on pointer down; the notice is not part of it.
    <div
      onPointerDown={(event) => event.stopPropagation()}
      className="mb-3 flex items-center gap-3 rounded-md border border-border bg-muted/40 px-3 py-2"
    >
      <p className="min-w-0 flex-1 text-[13px] text-muted-foreground">
        {t(
          'vibeKanbanImport.emptyBoard',
          'No workspaces yet. Coming from Vibe Kanban? Bring your projects and worktrees over.'
        )}
      </p>
      <Button type="button" variant="outline" size="sm" onClick={onImport}>
        {t('vibeKanbanImport.title', 'Import from Vibe Kanban')}
      </Button>
    </div>
  )
}
