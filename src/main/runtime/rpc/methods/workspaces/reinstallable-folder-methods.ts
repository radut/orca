import { isFolderRepo } from '#shared/repository/repo-kind'
import { LOCAL_EXECUTION_HOST_ID } from '#shared/execution-host/execution-host'
import type { AgentStatusState } from '#shared/agent-status/contracts/agent-status-types'
import type {
  ReinstallableFoldersFreeResult,
  ReinstallableFoldersListResult,
  ReinstallableFoldersRefusal
} from '#shared/workspace-disk-space/reinstallable-folders'
import {
  ReinstallableFoldersFreeParams,
  ReinstallableFoldersListParams
} from '#shared/rpc-contract/workspace-space/workspace-space-params'
import type { Repo } from '#shared/repository/repo-types'
import { getLocalProjectWorktreeGitOptions } from '../../../../workspaces/execution-host/project-runtime-git-options'
import { summaryHostId } from '../../../../workspaces/cleanup/workspace-cleanup-folder-membership'
import {
  findReinstallableFolders,
  freeReinstallableFolders
} from '../../../../workspaces/space-analysis/reinstallable-folders'
import { defineMethod, type RpcContext } from '../../core'

const LIVE_AGENT_STATES: ReadonlySet<AgentStatusState> = new Set(['working', 'blocked', 'waiting'])

type ResolvedWorkspace =
  | { ok: true; path: string; gitOptions: ReturnType<typeof getLocalProjectWorktreeGitOptions> }
  | { ok: false; reason: ReinstallableFoldersRefusal }

/** The host's own row for the workspace, refused while any terminal or agent could be using its folders. */
async function resolveIdleWorkspace(
  runtime: RpcContext['runtime'],
  worktreeId: string
): Promise<ResolvedWorkspace> {
  const ps = await runtime.parts.overview
    .getWorktreePs(undefined, true, false, worktreeId)
    .catch(() => null)
  if (!ps) {
    return { ok: false, reason: 'activity-unknown' }
  }
  const summary = ps.worktrees.find(
    (row) => row.worktreeId === worktreeId && summaryHostId(row) === LOCAL_EXECUTION_HOST_ID
  )
  const store = runtime.parts.host.requireStore()
  const repo = summary
    ? store.getRepos().find((candidate: Repo) => candidate.id === summary.repoId)
    : undefined
  if (!summary || !repo) {
    return { ok: false, reason: 'not-found' }
  }
  if (summary.workspaceKind === 'folder-workspace' || isFolderRepo(repo)) {
    return { ok: false, reason: 'folder-workspace' }
  }
  if (summary.liveTerminalCount > 0) {
    return { ok: false, reason: 'live-terminal' }
  }
  if (summary.agents.some((agent) => LIVE_AGENT_STATES.has(agent.state))) {
    return { ok: false, reason: 'live-agent' }
  }
  // Older hosts omit the count, so absence is unknown liveness too.
  if (summary.unverifiableTerminalCount !== 0) {
    return { ok: false, reason: 'activity-unknown' }
  }
  return {
    ok: true,
    path: summary.path,
    gitOptions: getLocalProjectWorktreeGitOptions(store, repo)
  }
}

/** Lists git-ignored node_modules and CACHEDIR.TAG folders of an idle workspace on this host. */
export const REINSTALLABLE_FOLDERS_LIST_METHOD = defineMethod({
  name: 'workspaceSpace.listReinstallableFolders',
  permission: 'workspace',
  share: 'not-shared',
  callers: { phone: 'refused', teammate: 'refused' },
  params: ReinstallableFoldersListParams,
  handler: async (params, { runtime, signal }): Promise<ReinstallableFoldersListResult> => {
    const workspace = await resolveIdleWorkspace(runtime, params.worktreeId)
    if (!workspace.ok) {
      return workspace
    }
    const scan = await findReinstallableFolders({
      worktreePath: workspace.path,
      gitOptions: workspace.gitOptions,
      signal
    })
    return { ok: true, ...scan }
  }
})

/** Deletes confirmed folders that a fresh listing still selects, rechecking activity first. */
export const REINSTALLABLE_FOLDERS_FREE_METHOD = defineMethod({
  name: 'workspaceSpace.freeReinstallableFolders',
  permission: 'workspace',
  share: 'not-shared',
  callers: { phone: 'refused', teammate: 'refused' },
  params: ReinstallableFoldersFreeParams,
  handler: async (params, { runtime, signal }): Promise<ReinstallableFoldersFreeResult> => {
    const workspace = await resolveIdleWorkspace(runtime, params.worktreeId)
    if (!workspace.ok) {
      return workspace
    }
    const result = await freeReinstallableFolders({
      worktreePath: workspace.path,
      gitOptions: workspace.gitOptions,
      relativePaths: params.relativePaths,
      signal
    })
    return { ok: true, ...result }
  }
})

export const REINSTALLABLE_FOLDER_METHODS = [
  REINSTALLABLE_FOLDERS_LIST_METHOD,
  REINSTALLABLE_FOLDERS_FREE_METHOD
] as const
