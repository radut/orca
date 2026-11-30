import type { FederationAwayReason } from '../../../../../shared/orchestration/federation/federation-lease-contract'

/** What other parts of the coordinator say about hosts: which are down on purpose (a suspended pool
 *  member, a quiet laptop), and which an evidence provider may judge (pods, not laptops or servers). */
export class FederationLeaseProviders {
  private readonly away = new Set<() => ReadonlyMap<string, FederationAwayReason>>()
  private readonly evidenceScopes = new Set<() => ReadonlySet<string>>()

  registerAway(provider: () => ReadonlyMap<string, FederationAwayReason>): () => void {
    this.away.add(provider)
    return () => this.away.delete(provider)
  }

  /** Once any scope is registered, evidence is asked only for hosts in one of them. */
  registerEvidenceScope(provider: () => ReadonlySet<string>): () => void {
    this.evidenceScopes.add(provider)
    return () => this.evidenceScopes.delete(provider)
  }

  awayFor(environmentId: string): FederationAwayReason | null {
    for (const provider of this.away) {
      const reason = readSafely(() => provider().get(environmentId))
      if (reason) {
        return reason
      }
    }
    return null
  }

  evidenceAllowed(environmentId: string): boolean {
    if (this.evidenceScopes.size === 0) {
      return true
    }
    return [...this.evidenceScopes].some((scope) => readSafely(() => scope().has(environmentId)))
  }
}

function readSafely<T>(read: () => T): T | undefined {
  try {
    return read()
  } catch (error) {
    console.warn('[orchestration] Federation lease provider failed:', error)
    return undefined
  }
}
