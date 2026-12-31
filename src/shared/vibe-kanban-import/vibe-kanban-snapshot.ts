// Rows read from Vibe Kanban's local db.v2.sqlite, already resolved against the host's filesystem.

export const VIBE_KANBAN_TASK_STATUSES = [
  'todo',
  'inprogress',
  'inreview',
  'done',
  'cancelled'
] as const

export type VibeKanbanTaskStatus = (typeof VIBE_KANBAN_TASK_STATUSES)[number]

export type VibeKanbanRepo = {
  id: string
  path: string
  name: string
  displayName: string
  pathExists: boolean
  setupScript: string | null
  cleanupScript: string | null
  archiveScript: string | null
  devServerScript: string | null
  copyFiles: string | null
  parallelSetupScript: boolean
}

export type VibeKanbanTask = {
  id: string
  title: string
  description: string | null
  status: VibeKanbanTaskStatus
}

export type VibeKanbanWorkspace = {
  id: string
  taskId: string | null
  name: string | null
  branch: string
  archived: boolean
  executor: string | null
}

export type VibeKanbanWorkspaceRepo = {
  workspaceId: string
  repoId: string
  targetBranch: string
  /** The repo's worktree inside the workspace folder, or null when it is gone from disk. */
  worktreePath: string | null
}

export type VibeKanbanSnapshot = {
  databasePath: string
  repos: VibeKanbanRepo[]
  tasks: VibeKanbanTask[]
  workspaces: VibeKanbanWorkspace[]
  workspaceRepos: VibeKanbanWorkspaceRepo[]
}
