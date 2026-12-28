import React from 'react'
import { Badge } from '@/components/ui/badge'
import { DialogDisclosure } from '@/components/ui/dialog-parts'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import type {
  VibeKanbanImportPreviewReply,
  VibeKanbanImportRepo,
  VibeKanbanImportWorkspace
} from '../../../../../../shared/vibe-kanban-import/vibe-kanban-import-plan'
import {
  VIBE_KANBAN_TASK_STATUSES,
  type VibeKanbanTaskStatus
} from '../../../../../../shared/vibe-kanban-import/vibe-kanban-snapshot'

export type VibeKanbanImportPreviewData = Extract<VibeKanbanImportPreviewReply, { status: 'ok' }>

function vibeKanbanStatusLabel(status: VibeKanbanTaskStatus, t: Translate): string {
  switch (status) {
    case 'todo':
      return t('vibeKanbanImport.vkStatus.todo', 'To do')
    case 'inprogress':
      return t('vibeKanbanImport.vkStatus.inprogress', 'In progress')
    case 'inreview':
      return t('vibeKanbanImport.vkStatus.inreview', 'In review')
    case 'done':
      return t('vibeKanbanImport.vkStatus.done', 'Done')
    case 'cancelled':
      return t('vibeKanbanImport.vkStatus.cancelled', 'Cancelled')
  }
}

function SectionTitle({ children }: { children: React.ReactNode }): React.JSX.Element {
  return <h3 className="text-xs font-medium text-muted-foreground">{children}</h3>
}

function RepoRow({ repo }: { repo: VibeKanbanImportRepo }): React.JSX.Element {
  const t = useTranslate()
  return (
    <li className="flex min-w-0 items-center gap-2 py-1">
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] text-foreground">{repo.displayName}</div>
        <div className="truncate font-mono text-[11px] text-muted-foreground" title={repo.path}>
          {repo.path}
        </div>
      </div>
      {repo.setup ? (
        <Badge variant="outline">{t('vibeKanbanImport.repo.setupScript', 'Setup script')}</Badge>
      ) : null}
      {repo.missing ? (
        <Badge variant="warning">{t('vibeKanbanImport.repo.missing', 'Missing')}</Badge>
      ) : repo.inOrca ? (
        <Badge variant="secondary">{t('vibeKanbanImport.repo.inOrca', 'In Orca')}</Badge>
      ) : (
        <Badge variant="outline">{t('vibeKanbanImport.repo.new', 'New')}</Badge>
      )}
    </li>
  )
}

function WorkspaceRow({
  workspace,
  statusLabel
}: {
  workspace: VibeKanbanImportWorkspace
  statusLabel: (statusId: string) => string
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <li className="flex min-w-0 items-center gap-2 py-1">
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] text-foreground">
          {workspace.title ?? workspace.branch}
        </div>
        <div className="truncate font-mono text-[11px] text-muted-foreground">
          {workspace.branch}
        </div>
      </div>
      {workspace.archived ? (
        <Badge variant="secondary">{t('vibeKanbanImport.workspace.hidden', 'Stays hidden')}</Badge>
      ) : workspace.status ? (
        <Badge variant="outline">{statusLabel(workspace.status)}</Badge>
      ) : null}
    </li>
  )
}

export function VibeKanbanImportPreviewView({
  preview,
  statusLabel
}: {
  preview: VibeKanbanImportPreviewData
  statusLabel: (statusId: string) => string
}): React.JSX.Element {
  const t = useTranslate()
  const setupRepos = preview.repos.filter((repo) => repo.setup)
  const taskTotal = VIBE_KANBAN_TASK_STATUSES.reduce(
    (sum, status) => sum + preview.taskCounts[status],
    0
  )
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <p
        className="truncate font-mono text-[11px] text-muted-foreground"
        title={preview.databasePath}
      >
        {preview.databasePath}
      </p>

      <section className="flex flex-col gap-1">
        <SectionTitle>
          {t('vibeKanbanImport.section.projects', 'Projects ({{count}})', {
            count: preview.repos.length
          })}
        </SectionTitle>
        <ul className="scrollbar-sleek max-h-40 overflow-y-auto">
          {preview.repos.map((repo) => (
            <RepoRow key={repo.path} repo={repo} />
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-1">
        <SectionTitle>
          {t('vibeKanbanImport.section.workspaces', 'Workspaces with a worktree ({{count}})', {
            count: preview.workspaceCount
          })}
        </SectionTitle>
        {preview.workspaces.length > 0 ? (
          <ul className="scrollbar-sleek max-h-48 overflow-y-auto">
            {preview.workspaces.map((workspace) => (
              <WorkspaceRow
                key={workspace.worktreePath}
                workspace={workspace}
                statusLabel={statusLabel}
              />
            ))}
          </ul>
        ) : (
          <p className="text-[13px] text-muted-foreground">
            {t('vibeKanbanImport.workspace.none', 'No worktrees left on disk.')}
          </p>
        )}
        {preview.skippedWorkspaceCount > 0 ? (
          <p className="text-[12px] text-muted-foreground">
            {t(
              'vibeKanbanImport.workspace.skipped',
              '{{count}} workspaces are skipped because their worktree or project folder is gone.',
              {
                count: preview.skippedWorkspaceCount,
                defaultValue_one:
                  '1 workspace is skipped because its worktree or project folder is gone.'
              }
            )}
          </p>
        ) : null}
      </section>

      {taskTotal > 0 ? (
        <section className="flex flex-col gap-1">
          <SectionTitle>
            {t('vibeKanbanImport.section.tasks', 'Local tasks ({{count}})', { count: taskTotal })}
          </SectionTitle>
          <p className="text-[13px] text-foreground">
            {VIBE_KANBAN_TASK_STATUSES.filter((status) => preview.taskCounts[status] > 0)
              .map((status) => `${vibeKanbanStatusLabel(status, t)} ${preview.taskCounts[status]}`)
              .join(' · ')}
          </p>
          {preview.unstartedTaskCount > 0 ? (
            <p className="text-[12px] text-muted-foreground">
              {t(
                'vibeKanbanImport.tasks.unstarted',
                '{{count}} tasks were never started. Orca cards are workspaces, so they stay in Vibe Kanban.',
                {
                  count: preview.unstartedTaskCount,
                  defaultValue_one:
                    '1 task was never started. Orca cards are workspaces, so it stays in Vibe Kanban.'
                }
              )}
            </p>
          ) : null}
        </section>
      ) : null}

      {setupRepos.length > 0 ? (
        <DialogDisclosure
          variant="code"
          label={t('vibeKanbanImport.section.scripts', 'Setup scripts to save ({{count}})', {
            count: setupRepos.length
          })}
        >
          {setupRepos.map((repo) => (
            <div key={repo.path} className="pb-2">
              <div className="text-muted-foreground"># {repo.displayName}</div>
              <pre className="whitespace-pre-wrap break-words">{repo.setup?.setup}</pre>
            </div>
          ))}
        </DialogDisclosure>
      ) : null}
    </div>
  )
}
