import type { Repo } from '../../../../../src/shared/repository/repo-types'
import { getRepoExecutionHostId } from '../../../../../src/shared/execution-host/execution-host'
import { getProjectIdentityKey } from '../../../../../src/shared/project/host-setup/project-host-setup-projection'
import {
  matchProjectHostQuery,
  scoreProjectHostQuery
} from '../../../../../src/shared/project-host-query'
import type {
  NewWorkspaceProjectOption,
  NewWorkspaceRunTargetOption
} from './new-workspace-project-targets'

/** Id of a project row narrowed to one host, unique across hosts. */
export function newWorkspaceProjectHostRowId(projectId: string, hostId: string): string {
  return `${projectId}\u0000${hostId}`
}

type SearchRepo = Pick<Repo, 'id' | 'displayName' | 'path'> &
  Partial<Pick<Repo, 'connectionId' | 'executionHostId' | 'upstream' | 'gitRemoteIdentity'>>

/** Projects matching the query; naming a host turns a project into one row per matching host. */
export function searchNewWorkspaceProjectOptions<TRepo extends SearchRepo>(
  options: readonly NewWorkspaceProjectOption<TRepo>[],
  repos: readonly TRepo[],
  query: string,
  hostLabelFor: (repo: TRepo) => string
): NewWorkspaceProjectOption<TRepo>[] {
  if (query.trim() === '') {
    return [...options]
  }
  const scored = options.flatMap((option) => {
    const hostRepos = uniqueHostRepos(repos, option.id)
    const hostLabels = hostRepos.map(hostLabelFor)
    const match = matchProjectHostQuery(query, {
      name: option.label,
      detail: option.detail,
      hostLabels
    })
    if (!match) {
      return []
    }
    if (!match.hostIndexes) {
      return [{ row: option, score: scoreProjectHostQuery(query, projectText(option)) }]
    }
    // Picking a host-narrowed row also picks that host, so the run target follows the query.
    return match.hostIndexes.map((index) => ({
      row: {
        ...option,
        id: newWorkspaceProjectHostRowId(option.id, getRepoExecutionHostId(hostRepos[index])),
        detail: hostLabels[index],
        repo: hostRepos[index]
      },
      score: scoreProjectHostQuery(query, projectText(option), hostLabels[index])
    }))
  })
  return byScore(scored)
}

function projectText(option: { label: string; detail?: string }) {
  return { name: option.label, detail: option.detail }
}

// Array sort is stable, so equal scores keep the list's own order.
function byScore<T>(scored: readonly { row: T; score: number }[]): T[] {
  return [...scored].sort((a, b) => b.score - a.score).map(({ row }) => row)
}

export function searchNewWorkspaceRunTargetOptions<TRepo extends SearchRepo>(
  options: readonly NewWorkspaceRunTargetOption<TRepo>[],
  query: string
): NewWorkspaceRunTargetOption<TRepo>[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  return options.filter((option) => {
    const text = `${option.label} ${option.detail}`.toLowerCase()
    return words.every((word) => text.includes(word))
  })
}

function uniqueHostRepos<TRepo extends SearchRepo>(
  repos: readonly TRepo[],
  projectId: string
): TRepo[] {
  const byHost = new Map<string, TRepo>()
  for (const repo of repos) {
    const hostId = getRepoExecutionHostId(repo)
    if (getProjectIdentityKey(repo) === projectId && !byHost.has(hostId)) {
      byHost.set(hostId, repo)
    }
  }
  return [...byHost.values()]
}
