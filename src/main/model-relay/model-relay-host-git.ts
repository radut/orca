import { hostMayRelayNow } from '../runtime/orchestration/worker-accounts/worker-account-trust'
import { gitScopeFromCheckout } from './model-relay-git-scope'
import type { ModelRelayGitScope } from './model-relay-launch-tokens'

/** The coordinator's own checkout of the project a host's repository belongs to; null leaves the
 *  launch without git. Installed by the host registry (host repo -> project -> local checkout). */
type RelayGitCheckout = (environmentId: string, repoSelector: string) => Promise<string | null>

let gitCheckoutFor: RelayGitCheckout = async () => null

export function installRelayGitCheckout(lookup: RelayGitCheckout | null): void {
  gitCheckoutFor = lookup ?? (async () => null)
}

export function relayGitCheckoutFor(
  environmentId: string,
  repoSelector: string
): Promise<string | null> {
  return gitCheckoutFor(environmentId, repoSelector)
}

/** The work placed on a host or being restored to it (placement's hostGitWork): the pairing, and
 *  per start its host repository selector or, for a new child, its caller's workspace id here.
 *  Null when the host has none. */
export type RelayHostWork = {
  peerFingerprint: string
  work: readonly { hostRepo: string | null; callerWorktree: string | null }[]
}
type RelayHostDispatches = (environmentId: string) => Promise<RelayHostWork | null>

let hostDispatches: RelayHostDispatches = async () => null

export function installRelayHostDispatches(lookup: RelayHostDispatches | null): void {
  hostDispatches = lookup ?? (async () => null)
}

/** Read-only scope of one of the coordinator's checkouts: what a job or a host runtime may fetch. */
export async function relayReadScopeFor(
  environmentId: string,
  repoSelector: string
): Promise<ModelRelayGitScope | null> {
  const checkout = await gitCheckoutFor(environmentId, repoSelector)
  const scope = checkout ? await gitScopeFromCheckout(checkout) : null
  return scope && scope.read.length > 0
    ? { read: scope.read, push: null, protectedBranches: [] }
    : null
}

/**
 * What a host's own Orca may fetch on its client certificate alone (worktree provisioning, move
 * restore): the repositories of the Dispatches placed on it or being restored to it, worked out
 * from the coordinator's checkouts on every request. Empty when the host may not relay now.
 */
export async function hostGitReadScope(environmentId: string): Promise<readonly string[]> {
  const placed = await hostDispatches(environmentId)
  if (!placed || !hostMayRelayNow(environmentId, placed.peerFingerprint)) {
    return []
  }
  const read = new Set<string>()
  for (const { hostRepo, callerWorktree } of placed.work) {
    // A workspace id is `<repoId>::<path>`; the scope reads that repository's main checkout.
    const checkout = hostRepo
      ? await gitCheckoutFor(environmentId, hostRepo)
      : (callerWorktree?.split('::')[1] ?? null)
    for (const entry of checkout ? ((await gitScopeFromCheckout(checkout))?.read ?? []) : []) {
      read.add(entry)
    }
  }
  return [...read]
}
