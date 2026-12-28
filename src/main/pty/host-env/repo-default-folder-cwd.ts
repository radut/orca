import { realpath, stat } from 'node:fs/promises'
import path from 'node:path'
import { LOCAL_EXECUTION_HOST_ID } from '#shared/execution-host/execution-host'
import { normalizeRuntimePathForComparison } from '#shared/file-access/cross-platform-path'
import { isWslUncPath } from '#shared/file-access/wsl-paths'
import { normalizeRepoDefaultFolder } from '#shared/repository/repo-default-folder'
import { isFolderRepo } from '#shared/repository/repo-kind'
import { physicalWorkspaceOf } from '#shared/workspace/identity/person-workspace-key'
import { parseWorkspaceKey } from '#shared/workspace/identity/workspace-scope'
import { splitWorktreeIdForFilesystem } from '#shared/worktree/id'
import { readWorktreeMetaForHost } from '../../persistence/host-qualified-worktree-meta'
import type { Store } from '../../persistence/loading-store/store'

/** The repo's default folder under `root`, or null when invalid, missing, or resolving outside it. */
export async function resolveContainedDefaultFolder(
  root: string,
  defaultFolder: unknown
): Promise<string | null> {
  const relative = normalizeRepoDefaultFolder(defaultFolder)
  if (!relative) {
    return null
  }
  const candidate = path.join(root, ...relative.split('/'))
  try {
    const [realRoot, realCandidate] = await Promise.all([realpath(root), realpath(candidate)])
    const inside = path.relative(realRoot, realCandidate)
    // Symlinks may point anywhere; only a folder that stays inside the checkout may become the cwd.
    if (!inside || inside.startsWith('..') || path.isAbsolute(inside)) {
      return null
    }
    return (await stat(realCandidate)).isDirectory() ? candidate : null
  } catch {
    return null
  }
}

/**
 * A fresh terminal or agent asked to start at a repo worktree's root starts in the repo's default
 * folder instead. Runs on the host that owns the checkout (SSH hosts run their own runtime).
 */
export async function applyRepoDefaultFolderCwd(
  store: Pick<Store, 'getRepoForHost' | 'getWorktreeMetaForHost'> | undefined,
  worktreeId: string | undefined,
  cwd: string | undefined,
  connectionId: string | null | undefined,
  passiveWslStart: boolean
): Promise<string | undefined> {
  if (connectionId || !store || !worktreeId || !cwd?.trim()) {
    return cwd
  }
  const workspaceId = physicalWorkspaceOf(worktreeId)
  if (parseWorkspaceKey(workspaceId)?.type === 'folder') {
    return cwd
  }
  const parsed = splitWorktreeIdForFilesystem(workspaceId)
  if (
    !parsed ||
    normalizeRuntimePathForComparison(path.resolve(parsed.worktreePath, cwd)) !==
      normalizeRuntimePathForComparison(parsed.worktreePath)
  ) {
    return cwd
  }
  // Probing a stopped distro's folder would boot it; only the user's own start may.
  if (passiveWslStart && isWslUncPath(parsed.worktreePath)) {
    return cwd
  }
  const repo = store.getRepoForHost(parsed.repoId, LOCAL_EXECUTION_HOST_ID)
  if (!repo?.defaultFolder || isFolderRepo(repo)) {
    return cwd
  }
  // Task folders already choose their own start folder.
  if (readWorktreeMetaForHost(store, workspaceId, LOCAL_EXECUTION_HOST_ID)?.taskFolderRoot) {
    return cwd
  }
  return (await resolveContainedDefaultFolder(parsed.worktreePath, repo.defaultFolder)) ?? cwd
}
