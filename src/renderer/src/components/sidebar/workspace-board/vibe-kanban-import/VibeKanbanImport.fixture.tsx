import { defineFixture } from '../../../../component-fixtures/component-fixture'
import {
  VibeKanbanImportPreviewView,
  type VibeKanbanImportPreviewData
} from './VibeKanbanImportPreviewView'
import { VibeKanbanImportResultView } from './VibeKanbanImportResultView'
import { VibeKanbanImportEmptyBoardNotice } from './VibeKanbanImportEmptyBoardNotice'

const preview: VibeKanbanImportPreviewData = {
  status: 'ok',
  databasePath: '/home/dev/.local/share/vibe-kanban/db.v2.sqlite',
  repos: [
    {
      path: '/home/dev/code/acme-api',
      displayName: 'Acme API',
      inOrca: false,
      missing: false,
      setup: {
        provider: 'vibe-kanban',
        label: 'Vibe Kanban',
        files: [],
        setup: 'pnpm install\ncp ../.env.local .env',
        unsupportedFields: ['dev_server_script']
      }
    },
    {
      path: '/home/dev/code/acme-web',
      displayName: 'Acme Web',
      inOrca: true,
      missing: false,
      setup: null
    },
    {
      path: '/home/dev/code/old-prototype',
      displayName: 'Old prototype',
      inOrca: false,
      missing: true,
      setup: null
    }
  ],
  taskCounts: { todo: 3, inprogress: 2, inreview: 1, done: 4, cancelled: 1 },
  unstartedTaskTitles: ['Write changelog', 'Bump Node', 'Audit logging'],
  unstartedTaskCount: 3,
  workspaces: [
    {
      worktreePath: '/var/tmp/vibe-kanban/worktrees/a1f2-add-rate/acme-api',
      repoPath: '/home/dev/code/acme-api',
      branch: 'vk/a1f2-add-rate-limiting',
      baseBranch: 'main',
      title: 'Add rate limiting',
      comment: 'Limit to 100 requests a minute',
      vibeKanbanStatus: 'inprogress',
      status: 'in-progress',
      archived: false,
      executor: 'CLAUDE_CODE'
    },
    {
      worktreePath: '/var/tmp/vibe-kanban/worktrees/b7c3-fix-login/acme-web',
      repoPath: '/home/dev/code/acme-web',
      branch: 'vk/b7c3-fix-login-redirect',
      baseBranch: 'main',
      title: 'Fix login redirect',
      comment: null,
      vibeKanbanStatus: 'inreview',
      status: 'in-review',
      archived: false,
      executor: 'CODEX'
    },
    {
      worktreePath: '/var/tmp/vibe-kanban/worktrees/c9d0-drop-v1/acme-api',
      repoPath: '/home/dev/code/acme-api',
      branch: 'vk/c9d0-drop-v1-api',
      baseBranch: 'main',
      title: 'Drop v1 API',
      comment: null,
      vibeKanbanStatus: 'cancelled',
      status: 'completed',
      archived: true,
      executor: null
    }
  ],
  skippedWorkspaces: [{ name: 'vk/e4f5-old-spike', reason: 'worktree-missing' }],
  workspaceCount: 3,
  skippedWorkspaceCount: 1,
  boardStatuses: [
    { id: 'todo', label: 'Todo' },
    { id: 'in-progress', label: 'In progress' },
    { id: 'in-review', label: 'In review' },
    { id: 'completed', label: 'Done' }
  ]
}

const statusLabels: Record<string, string> = {
  'in-progress': 'In progress',
  'in-review': 'In review',
  completed: 'Done'
}

export const previewList = defineFixture({
  width: 520,
  render: () => (
    <div className="p-4">
      <VibeKanbanImportPreviewView preview={preview} statusLabel={(id) => statusLabels[id] ?? id} />
    </div>
  )
})

export const result = defineFixture({
  width: 520,
  render: () => (
    <div className="p-4">
      <VibeKanbanImportResultView
        result={{
          reposAdded: 1,
          reposExisting: 1,
          scriptsImported: 1,
          workspacesShown: 2,
          cardsUpdated: 2,
          unstartedTasks: 3,
          failures: []
        }}
      />
    </div>
  )
})

export const emptyBoard = defineFixture({
  width: 720,
  render: () => (
    <div className="p-4">
      <VibeKanbanImportEmptyBoardNotice onImport={() => {}} />
    </div>
  )
})
