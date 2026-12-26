import type { Repo } from '../../../../shared/repository/repo-types'

/** A host from before agent sandboxes drops the field; showing it on would overstate protection. */
export function agentSandboxUpdateDropped(
  sent: Repo['agentSandbox'] | null | undefined,
  updated: Repo | undefined | null
): boolean {
  return (
    sent !== undefined && JSON.stringify(updated?.agentSandbox ?? null) !== JSON.stringify(sent)
  )
}

export function mergeAgentSandbox(
  repo: Repo,
  value: Repo['agentSandbox'] | null | undefined
): Repo {
  if (value === undefined) {
    return repo
  }
  const { agentSandbox: _agentSandbox, ...rest } = repo
  return value === null ? rest : { ...rest, agentSandbox: value }
}
