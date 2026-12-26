import type { Repo } from '../../shared/repository/repo-types'
import type { WorktreeMeta } from '../../shared/worktree/meta-types'
import type { OrcaHooks, RepoHookSettings } from '../../shared/workspace-setup/orca-yaml-hook-types'
import {
  buildImportedHookSettings,
  hasEffectiveSetupCommand
} from '../../shared/workspace-setup/setup-script-import-hook-settings'
import { normalizeRuntimePathForComparison } from '../../shared/file-access/cross-platform-path'
import type {
  VibeKanbanImportPreview,
  VibeKanbanImportWorkspace
} from '../../shared/vibe-kanban-import/vibe-kanban-import-plan'
import type { VibeKanbanImportResult } from '../../shared/vibe-kanban-import/vibe-kanban-import-result'
import { errorMessage } from '../../shared/errors/error-message'

type CardMeta = Pick<
  WorktreeMeta,
  'displayName' | 'displayNameIsPinned' | 'comment' | 'workspaceStatus'
>

export type VibeKanbanImportHost = {
  addRepo: (path: string) => Promise<Repo>
  checkRepoHooks: (repo: Repo) => Promise<{ hasHooks: boolean; hooks: OrcaHooks | null }>
  updateRepo: (
    repo: Repo,
    updates: { hookSettings?: RepoHookSettings; importedExternalWorktreePaths?: string[] }
  ) => Promise<Repo>
  /** Stored meta only: the listed worktree fills defaults (status), so it can't tell unset from chosen. */
  readWorktreeMeta: (worktreePath: string) => Promise<CardMeta | undefined>
  updateWorktree: (worktreePath: string, updates: Partial<CardMeta>) => Promise<void>
}

function errorText(error: unknown): string {
  return errorMessage(error)
}

// Orca stores a default status with the first meta write, so "unset" only holds until then.
function cardUpdates(
  meta: CardMeta | undefined,
  source: VibeKanbanImportWorkspace,
  firstImport: boolean
): Parameters<VibeKanbanImportHost['updateWorktree']>[1] | null {
  if (!firstImport && meta) {
    return null
  }
  const updates: Parameters<VibeKanbanImportHost['updateWorktree']>[1] = {}
  if (source.title && !meta?.displayName && meta?.displayNameIsPinned === undefined) {
    updates.displayName = source.title
    updates.displayNameIsPinned = true
  }
  if (source.comment && !meta?.comment?.trim()) {
    updates.comment = source.comment
  }
  if (source.status) {
    updates.workspaceStatus = source.status
  }
  return Object.keys(updates).length > 0 ? updates : null
}

async function importRepo(
  host: VibeKanbanImportHost,
  source: VibeKanbanImportPreview['repos'][number],
  result: VibeKanbanImportResult
): Promise<Repo | null> {
  try {
    const repo = await host.addRepo(source.path)
    if (source.inOrca) {
      result.reposExisting += 1
    } else {
      result.reposAdded += 1
    }
    if (!source.setup) {
      return repo
    }
    const hooks = await host.checkRepoHooks(repo)
    if (hasEffectiveSetupCommand(repo, hooks)) {
      return repo
    }
    const updated = await host.updateRepo(repo, {
      hookSettings: buildImportedHookSettings(repo, source.setup, hooks.hasHooks)
    })
    result.scriptsImported += 1
    return updated
  } catch (error) {
    result.failures.push({ path: source.path, message: errorText(error) })
    return null
  }
}

export async function applyVibeKanbanImport(
  host: VibeKanbanImportHost,
  preview: VibeKanbanImportPreview
): Promise<VibeKanbanImportResult> {
  const result: VibeKanbanImportResult = {
    reposAdded: 0,
    reposExisting: 0,
    scriptsImported: 0,
    workspacesShown: 0,
    cardsUpdated: 0,
    unstartedTasks: preview.unstartedTaskCount,
    failures: []
  }
  const reposByKey = new Map<string, Repo>()
  for (const source of preview.repos) {
    if (source.missing) {
      continue
    }
    const repo = await importRepo(host, source, result)
    if (repo) {
      reposByKey.set(normalizeRuntimePathForComparison(source.path), repo)
    }
  }

  // Archived Vibe Kanban workspaces stay hidden; they remain under the project's hidden worktrees.
  const visible = preview.workspaces.filter((workspace) => !workspace.archived)
  const newlyShown = new Set<string>()
  const pathsByRepoKey = new Map<string, string[]>()
  for (const workspace of visible) {
    const key = normalizeRuntimePathForComparison(workspace.repoPath)
    pathsByRepoKey.set(key, [...(pathsByRepoKey.get(key) ?? []), workspace.worktreePath])
  }
  for (const [key, paths] of pathsByRepoKey) {
    const repo = reposByKey.get(key)
    if (!repo) {
      continue
    }
    const known = new Set(
      (repo.importedExternalWorktreePaths ?? []).map(normalizeRuntimePathForComparison)
    )
    const added = paths.filter((path) => !known.has(normalizeRuntimePathForComparison(path)))
    if (added.length === 0) {
      continue
    }
    try {
      await host.updateRepo(repo, {
        importedExternalWorktreePaths: [...(repo.importedExternalWorktreePaths ?? []), ...added]
      })
      result.workspacesShown += added.length
      for (const path of added) {
        newlyShown.add(normalizeRuntimePathForComparison(path))
      }
    } catch (error) {
      result.failures.push({ path: repo.path, message: errorText(error) })
    }
  }

  for (const workspace of visible) {
    if (!reposByKey.has(normalizeRuntimePathForComparison(workspace.repoPath))) {
      continue
    }
    try {
      const meta = await host.readWorktreeMeta(workspace.worktreePath)
      const updates = cardUpdates(
        meta,
        workspace,
        newlyShown.has(normalizeRuntimePathForComparison(workspace.worktreePath))
      )
      if (updates) {
        await host.updateWorktree(workspace.worktreePath, updates)
        result.cardsUpdated += 1
      }
    } catch (error) {
      result.failures.push({ path: workspace.worktreePath, message: errorText(error) })
    }
  }
  return result
}
