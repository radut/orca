import type { RpcResultByMethod } from '#shared/rpc-contract/rpc-result-by-method'
// One read of everything the tree shows, through the same runtime methods `repo list`,
// `worktree ps` and `terminal list` use.
import type { RuntimeClient } from '../../runtime/client'
import type { Repo } from '#shared/repository/repo-types'
import type {
  RuntimeWorktreePsResult,
  RuntimeWorktreePsSummary
} from '#shared/worktree/catalog/runtime-worktree-contracts'
import type { RuntimeTerminalSummaryWithoutPreview } from '#shared/terminal/runtime/runtime-terminal-contracts'
import { errorMessage } from '#shared/errors/error-message'

export type TuiProject = Pick<Repo, 'id' | 'displayName' | 'path' | 'kind'>

export type TuiSnapshot = {
  projects: TuiProject[]
  worktrees: RuntimeWorktreePsSummary[]
  terminals: RuntimeTerminalSummaryWithoutPreview[]
  truncated: boolean
  /** Set when terminals could not be listed; the tree still shows workspaces and chats. */
  terminalsUnavailable?: string
}

// Generous: the tree pages locally, and one read keeps every status consistent.
const LIST_LIMIT = 2000

export async function readTuiSnapshot(client: RuntimeClient): Promise<TuiSnapshot> {
  const [repos, ps, terminals] = await Promise.all([
    client.call<Extract<RpcResultByMethod['repo.list'], { repos: unknown }>>('repo.list', {}),
    client.call<RuntimeWorktreePsResult>('worktree.ps', { limit: LIST_LIMIT }),
    client
      .call('terminal.list', {
        limit: LIST_LIMIT,
        includePreview: false,
        includeVisualLayouts: false
      })
      .then((response) => ({ ok: true as const, result: response.result }))
      .catch((error: unknown) => ({
        ok: false as const,
        message: errorMessage(error)
      }))
  ])
  return {
    projects: repos.result.repos.map(({ id, displayName, path, kind }) => ({
      id,
      displayName,
      path,
      kind
    })),
    worktrees: ps.result.worktrees.filter((row) => !row.isArchived && !row.removing),
    terminals: terminals.ok ? terminals.result.terminals : [],
    truncated: ps.result.truncated || (terminals.ok && terminals.result.truncated),
    ...(terminals.ok ? {} : { terminalsUnavailable: terminals.message })
  }
}
