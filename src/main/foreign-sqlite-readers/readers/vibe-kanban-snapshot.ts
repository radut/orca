import { existsSync, statSync } from 'node:fs'
import { join } from 'node:path'
import SyncDatabase from '../../sqlite/sync-database'
import type { SqliteRow } from '../../sqlite/sqlite-statement'
import { columnExists, tableExists } from '../../opencode-usage/schema-helpers'
import type { VibeKanbanSnapshotRead } from '../vibe-kanban-snapshot-result'
import {
  VIBE_KANBAN_TASK_STATUSES,
  type VibeKanbanRepo,
  type VibeKanbanSnapshot,
  type VibeKanbanTask,
  type VibeKanbanTaskStatus,
  type VibeKanbanWorkspace,
  type VibeKanbanWorkspaceRepo
} from '../../../shared/vibe-kanban-import/vibe-kanban-snapshot'

class VibeKanbanDatabaseError extends Error {
  constructor(
    readonly code: 'not_found' | 'unsupported_schema' | 'unreadable',
    message: string
  ) {
    super(message)
  }
}

const REQUIRED_TABLES = ['repos', 'workspaces', 'workspace_repos'] as const

function text(row: SqliteRow, key: string): string | null {
  const value = row[key]
  return typeof value === 'string' ? value : null
}

function optionalColumn(db: SyncDatabase, table: string, column: string, alias = column): string {
  return columnExists(db, table, column) ? `${column} AS ${alias}` : `NULL AS ${alias}`
}

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

function isTaskStatus(value: string | null): value is VibeKanbanTaskStatus {
  return VIBE_KANBAN_TASK_STATUSES.some((status) => status === value)
}

/** Current layout puts each repo at `<workspace>/<repo name>`; single-repo workspaces before it were the worktree. */
function resolveWorktreePath(
  containerRef: string | null,
  repoName: string,
  repoCount: number
): string | null {
  if (!containerRef) {
    return null
  }
  const nested = join(containerRef, repoName)
  if (existsSync(join(nested, '.git'))) {
    return nested
  }
  return repoCount === 1 && existsSync(join(containerRef, '.git')) ? containerRef : null
}

function readRepos(db: SyncDatabase, checkPaths: boolean): VibeKanbanRepo[] {
  const rows = db
    .prepare(
      `SELECT lower(hex(id)) AS id, path, name, display_name,
        ${optionalColumn(db, 'repos', 'setup_script')},
        ${optionalColumn(db, 'repos', 'cleanup_script')},
        ${optionalColumn(db, 'repos', 'archive_script')},
        ${optionalColumn(db, 'repos', 'dev_server_script')},
        ${optionalColumn(db, 'repos', 'copy_files')},
        ${optionalColumn(db, 'repos', 'parallel_setup_script')}
      FROM repos ORDER BY display_name`
    )
    .all()
  return rows.flatMap((row) => {
    const path = text(row, 'path')
    const id = text(row, 'id')
    if (!path || !id) {
      return []
    }
    const name = text(row, 'name') ?? ''
    return [
      {
        id,
        path,
        name,
        displayName: text(row, 'display_name') ?? name,
        // The setup card only matches one path; it doesn't need every checkout stat'ed.
        pathExists: checkPaths ? isDirectory(path) : true,
        setupScript: text(row, 'setup_script'),
        cleanupScript: text(row, 'cleanup_script'),
        archiveScript: text(row, 'archive_script'),
        devServerScript: text(row, 'dev_server_script'),
        copyFiles: text(row, 'copy_files'),
        parallelSetupScript: Number(row.parallel_setup_script) === 1
      }
    ]
  })
}

function readTasks(db: SyncDatabase): VibeKanbanTask[] {
  if (!tableExists(db, 'tasks')) {
    return []
  }
  const rows = db
    .prepare(
      'SELECT lower(hex(id)) AS id, title, description, status FROM tasks ORDER BY created_at'
    )
    .all()
  return rows.flatMap((row) => {
    const id = text(row, 'id')
    const status = text(row, 'status')
    return id && isTaskStatus(status)
      ? [{ id, title: text(row, 'title') ?? '', description: text(row, 'description'), status }]
      : []
  })
}

function readWorkspaces(
  db: SyncDatabase
): (VibeKanbanWorkspace & { containerRef: string | null; deleted: boolean })[] {
  const executorSql = tableExists(db, 'sessions')
    ? `(SELECT s.executor FROM sessions s WHERE s.workspace_id = w.id
        ORDER BY s.created_at DESC LIMIT 1)`
    : 'NULL'
  const rows = db
    .prepare(
      `SELECT lower(hex(w.id)) AS id, lower(hex(w.task_id)) AS task_id, w.container_ref,
        w.branch, ${optionalColumn(db, 'workspaces', 'name')},
        ${optionalColumn(db, 'workspaces', 'archived')},
        ${optionalColumn(db, 'workspaces', 'worktree_deleted')},
        ${executorSql} AS executor
      FROM workspaces w ORDER BY w.created_at`
    )
    .all()
  return rows.flatMap((row) => {
    const id = text(row, 'id')
    const branch = text(row, 'branch')
    if (!id || !branch) {
      return []
    }
    return [
      {
        id,
        taskId: text(row, 'task_id') || null,
        name: text(row, 'name'),
        branch,
        archived: Number(row.archived) === 1,
        executor: text(row, 'executor'),
        containerRef: text(row, 'container_ref'),
        deleted: Number(row.worktree_deleted) === 1
      }
    ]
  })
}

function withVibeKanbanDatabase<T>(databasePath: string, read: (db: SyncDatabase) => T): T {
  if (!existsSync(databasePath)) {
    throw new VibeKanbanDatabaseError('not_found', `No Vibe Kanban database at ${databasePath}`)
  }
  let db: SyncDatabase
  try {
    db = new SyncDatabase(databasePath, { readonly: true, fileMustExist: true })
    db.pragma('query_only = ON')
  } catch (error) {
    throw new VibeKanbanDatabaseError(
      'unreadable',
      error instanceof Error ? error.message : String(error)
    )
  }
  try {
    if (!REQUIRED_TABLES.every((table) => tableExists(db, table))) {
      throw new VibeKanbanDatabaseError(
        'unsupported_schema',
        'This Vibe Kanban database predates multi-repo workspaces; open it once in Vibe Kanban to upgrade it.'
      )
    }
    return read(db)
  } finally {
    db.close()
  }
}

function readSnapshot(db: SyncDatabase, databasePath: string): VibeKanbanSnapshot {
  const repos = readRepos(db, true)
  const reposById = new Map(repos.map((repo) => [repo.id, repo]))
  const workspaces = readWorkspaces(db)
  const workspacesById = new Map(workspaces.map((ws) => [ws.id, ws]))
  const linkRows = db
    .prepare(
      `SELECT lower(hex(workspace_id)) AS workspace_id, lower(hex(repo_id)) AS repo_id,
        target_branch FROM workspace_repos`
    )
    .all()
  const repoCountByWorkspace = new Map<string, number>()
  for (const row of linkRows) {
    const id = text(row, 'workspace_id') ?? ''
    repoCountByWorkspace.set(id, (repoCountByWorkspace.get(id) ?? 0) + 1)
  }
  const workspaceRepos: VibeKanbanWorkspaceRepo[] = linkRows.flatMap((row) => {
    const workspaceId = text(row, 'workspace_id')
    const repoId = text(row, 'repo_id')
    const workspace = workspaceId ? workspacesById.get(workspaceId) : undefined
    const repo = repoId ? reposById.get(repoId) : undefined
    if (!workspaceId || !repoId || !workspace) {
      return []
    }
    return [
      {
        workspaceId,
        repoId,
        targetBranch: text(row, 'target_branch') ?? '',
        worktreePath:
          repo && !workspace.deleted
            ? resolveWorktreePath(
                workspace.containerRef,
                repo.name,
                repoCountByWorkspace.get(workspaceId) ?? 0
              )
            : null
      }
    ]
  })
  return {
    databasePath,
    repos,
    tasks: readTasks(db),
    workspaces: workspaces.map(({ containerRef: _containerRef, deleted: _deleted, ...ws }) => ws),
    workspaceRepos
  }
}

/** Open only in a worker: reads Vibe Kanban's database and resolves its worktrees on this host. */
export function readVibeKanbanSnapshot(
  databasePath: string,
  reposOnly: boolean
): VibeKanbanSnapshotRead {
  try {
    const snapshot = withVibeKanbanDatabase(databasePath, (db) =>
      reposOnly
        ? {
            databasePath,
            repos: readRepos(db, false),
            tasks: [],
            workspaces: [],
            workspaceRepos: []
          }
        : readSnapshot(db, databasePath)
    )
    return { status: 'ok', snapshot }
  } catch (error) {
    return error instanceof VibeKanbanDatabaseError
      ? { status: error.code, message: error.message }
      : { status: 'unreadable', message: error instanceof Error ? error.message : String(error) }
  }
}
