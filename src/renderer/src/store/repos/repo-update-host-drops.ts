import type { Repo } from '../../../../shared/repository/repo-types'
import { agentAccountPinsDropped } from '../../../../shared/agent-accounts/agent-account-pin'
import type { RepoUpdate } from '../../../../shared/rpc-contract/projects/repo-update'

/** Whether the host's answer lost a field it was asked to change, as a host older than the field does. */
export function hostDroppedRepoUpdate(
  updates: RepoUpdate,
  updatedRepo: Repo | undefined | null
): boolean {
  if (
    updates.projectGroupOrder !== undefined &&
    (!updatedRepo || (updatedRepo.projectGroupOrder ?? null) !== updates.projectGroupOrder)
  ) {
    return true
  }
  // A host from before account pins or dictionaries drops them and still answers with its row.
  if (
    agentAccountPinsDropped(updates, updatedRepo) ||
    (updates.dictationTerms !== undefined &&
      JSON.stringify(updatedRepo?.dictationTerms ?? []) !== JSON.stringify(updates.dictationTerms))
  ) {
    return true
  }
  // A host from before hidden projects drops the field, which would otherwise read as hidden.
  if (updates.hiddenAt !== undefined && (updatedRepo?.hiddenAt ?? null) !== updates.hiddenAt) {
    return true
  }
  // A host from before per-repo browser profiles drops the field and still answers with its row.
  return (
    updates.browserProfileId !== undefined &&
    (updatedRepo?.browserProfileId ?? null) !== updates.browserProfileId
  )
}
