import { normalizeRuntimePathForComparison } from '../file-access/cross-platform-path'
import type { SetupScriptImportCandidate } from '../workspace-setup/setup-script-imports'
import { buildVibeKanbanSetupCandidate } from '../workspace-setup/setup-script-import-vibe-kanban'
import type { VibeKanbanSnapshot, VibeKanbanTaskStatus } from './vibe-kanban-snapshot'

const ORCA_STATUS_BY_VIBE_KANBAN_STATUS: Record<VibeKanbanTaskStatus, string> = {
  todo: 'todo',
  inprogress: 'in-progress',
  inreview: 'in-review',
  done: 'completed',
  cancelled: 'completed'
}

export const VIBE_KANBAN_IMPORT_LIST_LIMIT = 200

export type VibeKanbanImportRepo = {
  path: string
  displayName: string
  /** Already a project on this host: kept as is. */
  inOrca: boolean
  /** The checkout is gone from disk, so it can't be added. */
  missing: boolean
  setup: SetupScriptImportCandidate | null
}

export type VibeKanbanImportWorkspace = {
  worktreePath: string
  repoPath: string
  branch: string
  baseBranch: string
  title: string | null
  comment: string | null
  vibeKanbanStatus: VibeKanbanTaskStatus | null
  /** An id from the host's board statuses, or null to leave the lane as is. */
  status: string | null
  archived: boolean
  executor: string | null
}

export type VibeKanbanImportSkippedWorkspace = {
  name: string
  reason: 'worktree-missing' | 'repo-missing'
}

export type VibeKanbanImportPreview = {
  databasePath: string
  repos: VibeKanbanImportRepo[]
  taskCounts: Record<VibeKanbanTaskStatus, number>
  /** Tasks never started in a workspace: an Orca card needs a worktree, so they stay behind. */
  unstartedTaskTitles: string[]
  unstartedTaskCount: number
  workspaces: VibeKanbanImportWorkspace[]
  skippedWorkspaces: VibeKanbanImportSkippedWorkspace[]
}

/** The preview as the host sends it: lists capped at VIBE_KANBAN_IMPORT_LIST_LIMIT, full counts alongside. */
export type VibeKanbanImportPreviewReply =
  | (VibeKanbanImportPreview & {
      status: 'ok'
      workspaceCount: number
      skippedWorkspaceCount: number
      /** The host's board statuses, so a remote host's custom labels show in the preview. */
      boardStatuses: { id: string; label: string }[]
    })
  | {
      status: 'not_found' | 'unsupported_schema' | 'unreadable'
      databasePath: string
      message: string
    }

export function buildVibeKanbanImportPreview(
  snapshot: VibeKanbanSnapshot,
  host: { repoPaths: readonly string[]; statusIds: readonly string[] }
): VibeKanbanImportPreview {
  const orcaRepoKeys = new Set(host.repoPaths.map(normalizeRuntimePathForComparison))
  const statusIds = new Set(host.statusIds)
  const reposById = new Map(snapshot.repos.map((repo) => [repo.id, repo]))
  const tasksById = new Map(snapshot.tasks.map((task) => [task.id, task]))
  const workspacesById = new Map(snapshot.workspaces.map((ws) => [ws.id, ws]))

  const taskCounts: Record<VibeKanbanTaskStatus, number> = {
    todo: 0,
    inprogress: 0,
    inreview: 0,
    done: 0,
    cancelled: 0
  }
  for (const task of snapshot.tasks) {
    taskCounts[task.status] += 1
  }

  const workspaces: VibeKanbanImportWorkspace[] = []
  const skippedWorkspaces: VibeKanbanImportSkippedWorkspace[] = []
  const startedTaskIds = new Set<string>()
  for (const link of snapshot.workspaceRepos) {
    const workspace = workspacesById.get(link.workspaceId)
    const repo = reposById.get(link.repoId)
    if (!workspace) {
      continue
    }
    const task = workspace.taskId ? tasksById.get(workspace.taskId) : undefined
    if (task) {
      startedTaskIds.add(task.id)
    }
    const title = task?.title.trim() || workspace.name?.trim() || null
    if (!repo || !repo.pathExists) {
      skippedWorkspaces.push({ name: title ?? workspace.branch, reason: 'repo-missing' })
      continue
    }
    if (!link.worktreePath) {
      skippedWorkspaces.push({ name: title ?? workspace.branch, reason: 'worktree-missing' })
      continue
    }
    const mapped = task ? ORCA_STATUS_BY_VIBE_KANBAN_STATUS[task.status] : null
    workspaces.push({
      worktreePath: link.worktreePath,
      repoPath: repo.path,
      branch: workspace.branch,
      baseBranch: link.targetBranch,
      title,
      comment: task?.description?.trim() || null,
      vibeKanbanStatus: task?.status ?? null,
      status: mapped && statusIds.has(mapped) ? mapped : null,
      archived: workspace.archived || task?.status === 'cancelled',
      executor: workspace.executor
    })
  }

  const unstarted = snapshot.tasks.filter((task) => !startedTaskIds.has(task.id))
  return {
    databasePath: snapshot.databasePath,
    repos: snapshot.repos.map((repo) => ({
      path: repo.path,
      displayName: repo.displayName || repo.name,
      inOrca: orcaRepoKeys.has(normalizeRuntimePathForComparison(repo.path)),
      missing: !repo.pathExists,
      setup: buildVibeKanbanSetupCandidate(repo)
    })),
    taskCounts,
    unstartedTaskTitles: unstarted
      .slice(0, VIBE_KANBAN_IMPORT_LIST_LIMIT)
      .map((task) => task.title),
    unstartedTaskCount: unstarted.length,
    workspaces,
    skippedWorkspaces
  }
}
