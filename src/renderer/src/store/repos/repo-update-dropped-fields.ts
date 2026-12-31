import type { Repo } from '../../../../shared/repository/repo-types'
import type { RepoUpdate } from '../../../../shared/rpc-contract/projects/repo-update'
import { agentSandboxUpdateDropped } from './repo-update-agent-sandbox'

/** A host from before a field drops it and still answers with its row, so the update did not land. */
export function repoUpdateFieldDropped(
  sent: Pick<RepoUpdate, 'hiddenAt' | 'browserProfileId' | 'agentSandbox'>,
  updated: Repo | undefined | null
): boolean {
  // A dropped hiddenAt would otherwise read as hidden.
  if (sent.hiddenAt !== undefined && (updated?.hiddenAt ?? null) !== sent.hiddenAt) {
    return true
  }
  if (
    sent.browserProfileId !== undefined &&
    (updated?.browserProfileId ?? null) !== sent.browserProfileId
  ) {
    return true
  }
  return agentSandboxUpdateDropped(sent.agentSandbox, updated)
}
