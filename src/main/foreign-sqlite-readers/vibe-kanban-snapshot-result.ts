import { z } from 'zod'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import {
  VIBE_KANBAN_TASK_STATUSES,
  type VibeKanbanSnapshot
} from '../../shared/vibe-kanban-import/vibe-kanban-snapshot'

export type VibeKanbanSnapshotFailure = 'not_found' | 'unsupported_schema' | 'unreadable'

export type VibeKanbanSnapshotRead =
  | { status: 'ok'; snapshot: VibeKanbanSnapshot }
  | { status: VibeKanbanSnapshotFailure; message: string }

export function vibeKanbanSnapshotReadFailure(): VibeKanbanSnapshotRead {
  return { status: 'unreadable', message: 'Could not read the Vibe Kanban database.' }
}

const nullableString = lazyZodSchema(() => z.string().nullable())
const snapshotSchema = lazyZodSchema(() =>
  z.object({
    databasePath: z.string(),
    repos: z.array(
      z.object({
        id: z.string(),
        path: z.string(),
        name: z.string(),
        displayName: z.string(),
        pathExists: z.boolean(),
        setupScript: nullableString,
        cleanupScript: nullableString,
        archiveScript: nullableString,
        devServerScript: nullableString,
        copyFiles: nullableString,
        parallelSetupScript: z.boolean()
      })
    ),
    tasks: z.array(
      z.object({
        id: z.string(),
        title: z.string(),
        description: nullableString,
        status: z.enum(VIBE_KANBAN_TASK_STATUSES)
      })
    ),
    workspaces: z.array(
      z.object({
        id: z.string(),
        taskId: nullableString,
        name: nullableString,
        branch: z.string(),
        archived: z.boolean(),
        executor: nullableString
      })
    ),
    workspaceRepos: z.array(
      z.object({
        workspaceId: z.string(),
        repoId: z.string(),
        targetBranch: z.string(),
        worktreePath: nullableString
      })
    )
  })
)
const resultSchema = lazyZodSchema(() =>
  z.discriminatedUnion('status', [
    z.object({ status: z.literal('ok'), snapshot: snapshotSchema }),
    z.object({
      status: z.enum(['not_found', 'unsupported_schema', 'unreadable']),
      message: z.string()
    })
  ])
)

// Validate structured-clone replies at the worker boundary.
export function parseVibeKanbanSnapshotRead(value: unknown): VibeKanbanSnapshotRead | null {
  const parsed = resultSchema.safeParse(value)
  return parsed.success ? parsed.data : null
}
