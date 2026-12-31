// vibeKanbanImport.preview/apply: move a host's Vibe Kanban repos, scripts and workspaces into Orca.
import { isAbsolute } from 'node:path'
import { defineMethod, notShared } from '../../core'
import type { RpcContext } from '../../core'
import { VibeKanbanImportSource } from '../../../../../shared/rpc-contract/projects/vibe-kanban-import-params'
import { isRepoOnCatalogHost } from '../../../../../shared/execution-host/execution-host'
import {
  buildVibeKanbanImportPreview,
  VIBE_KANBAN_IMPORT_LIST_LIMIT,
  type VibeKanbanImportPreview,
  type VibeKanbanImportPreviewReply
} from '../../../../../shared/vibe-kanban-import/vibe-kanban-import-plan'
import { defaultVibeKanbanDatabasePath } from '../../../../vibe-kanban-import/vibe-kanban-database-location'
import { readVibeKanbanSnapshotFromWorker } from '../../../../foreign-sqlite-readers/foreign-sqlite-reader-spawn'
import { cloneDefaultWorkspaceStatuses } from '../../../../../shared/workspace/status/workspace-statuses'
import { applyVibeKanbanImport } from '../../../../vibe-kanban-import/vibe-kanban-import-apply'

type PreviewRead =
  | { status: 'ok'; preview: VibeKanbanImportPreview }
  | Exclude<VibeKanbanImportPreviewReply, { status: 'ok' }>

function boardStatuses(context: RpcContext): { id: string; label: string }[] {
  return (
    context.runtime.parts.commands.getUIState().workspaceStatuses ?? cloneDefaultWorkspaceStatuses()
  ).map(({ id, label }) => ({ id, label }))
}

async function readPreview(
  context: RpcContext,
  databasePathParam: string | undefined
): Promise<PreviewRead> {
  const databasePath = databasePathParam?.trim() || defaultVibeKanbanDatabasePath()
  if (!isAbsolute(databasePath)) {
    return { status: 'unreadable', databasePath, message: 'Use an absolute path to db.v2.sqlite.' }
  }
  const read = await readVibeKanbanSnapshotFromWorker(databasePath, false)
  if (read.status !== 'ok') {
    return { status: read.status, databasePath, message: read.message }
  }
  const runtime = context.runtime
  return {
    status: 'ok',
    preview: buildVibeKanbanImportPreview(read.snapshot, {
      repoPaths: runtime.parts.host
        .requireStore()
        .getRepos()
        .filter(isRepoOnCatalogHost)
        .map((repo) => repo.path),
      statusIds: boardStatuses(context).map((status) => status.id)
    })
  }
}

export const VIBE_KANBAN_IMPORT_METHODS = [
  defineMethod({
    name: 'vibeKanbanImport.preview',
    callers: { phone: 'refused', teammate: 'refused' },
    ...notShared('workspace'),
    params: VibeKanbanImportSource,
    handler: async (params, context): Promise<VibeKanbanImportPreviewReply> => {
      const read = await readPreview(context, params.databasePath)
      if (read.status !== 'ok') {
        return read
      }
      const { preview } = read
      return {
        status: 'ok',
        ...preview,
        workspaces: preview.workspaces.slice(0, VIBE_KANBAN_IMPORT_LIST_LIMIT),
        skippedWorkspaces: preview.skippedWorkspaces.slice(0, VIBE_KANBAN_IMPORT_LIST_LIMIT),
        workspaceCount: preview.workspaces.length,
        skippedWorkspaceCount: preview.skippedWorkspaces.length,
        boardStatuses: boardStatuses(context)
      }
    }
  }),
  defineMethod({
    name: 'vibeKanbanImport.apply',
    callers: { phone: 'refused', teammate: 'refused' },
    ...notShared('workspace'),
    params: VibeKanbanImportSource,
    handler: async (params, context) => {
      const { runtime } = context
      const read = await readPreview(context, params.databasePath)
      if (read.status !== 'ok') {
        throw new Error(read.message)
      }
      return applyVibeKanbanImport(
        {
          addRepo: (path) => runtime.addRepo(path, 'git'),
          checkRepoHooks: (repo) => runtime.checkRepoHooks(`id:${repo.id}`),
          updateRepo: (repo, updates) => runtime.updateRepo(`id:${repo.id}`, updates),
          readWorktreeMeta: async (path) => {
            const worktree = await runtime.parts.catalog.showManagedWorktree(`path:${path}`)
            return runtime.parts.host.requireStore().getWorktreeMeta?.(worktree.id)
          },
          updateWorktree: async (path, updates) => {
            await runtime.parts.workspaces.updateManagedWorktreeMeta(
              `path:${path}`,
              updates,
              context.callerScope
            )
          }
        },
        read.preview
      )
    }
  })
]
