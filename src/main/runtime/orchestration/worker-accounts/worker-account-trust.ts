/** A host's trust tier for logins: only `owner` hosts are handed Claude or Codex logins. */
export type WorkerAccountTrustTier = 'owner' | 'restricted' | 'none'

/** Keyed by the pairing too: trust given under one pairing never carries to a re-pair. */
type TrustLookup = (environmentId: string, peerFingerprint: string) => WorkerAccountTrustTier

// Until the host registry installs its lookup, every paired host is `none`: nothing is handed out.
let lookup: TrustLookup = () => 'none'

/** The host registry (placement) installs its trust lookup here; null restores the default. */
export function installWorkerAccountTrust(next: TrustLookup | null): void {
  lookup = next ?? (() => 'none')
}

export function hostTakesWorkerLogins(environmentId: string, peerFingerprint: string): boolean {
  return lookup(environmentId, peerFingerprint) === 'owner'
}

/** Any tier but none: agents there may run on this coordinator's accounts through its relay. */
export function hostMayUseCoordinatorAccounts(
  environmentId: string,
  peerFingerprint: string
): boolean {
  return lookup(environmentId, peerFingerprint) !== 'none'
}
