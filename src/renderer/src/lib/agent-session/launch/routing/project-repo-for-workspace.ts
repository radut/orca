import type { Repo } from '#shared/repository/repo-types'
import { parseExecutionHostId } from '#shared/execution-host/execution-host'
import { getRepoIdFromWorktreeId } from '#shared/worktree/id'
import type { AppState } from '@/store/types'
import {
  findIndexedRepoOwner,
  findIndexedRepoOwnerForHost
} from '@/lib/workspace/ownership/repo-owner-index'
import type { ProspectiveWorkspace } from './agent-launch-route-input'

/** The workspace's project row on its own host; a folder group or floating terminal has none. */
export function projectRepoForWorkspace(
  state: Pick<AppState, 'repos'>,
  workspace: ProspectiveWorkspace,
  executionHostId: string
): Repo | null {
  const repoId =
    workspace.repoId ??
    (workspace.worktreeId ? getRepoIdFromWorktreeId(workspace.worktreeId) : undefined)
  if (!repoId || workspace.kind === 'floating') {
    return null
  }
  const host = parseExecutionHostId(executionHostId)
  const onHost = host && findIndexedRepoOwnerForHost(state.repos, repoId, host.id)
  if (onHost) {
    return onHost
  }
  // Why: only an unambiguous id may stand in when the owner host's row isn't known yet.
  return findIndexedRepoOwner(state.repos, repoId)
    ? (state.repos.find((repo) => repo.id === repoId) ?? null)
    : null
}
