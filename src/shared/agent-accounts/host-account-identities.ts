/** Who an agent CLI on a host is signed in as: identity only, never a credential. */
export type HostAccountIdentity = {
  agent: 'claude' | 'codex'
  /** The sign-in email, lowercased; the key two hosts are compared on. */
  email: string
  /** The provider's own account or organization id, when known. */
  providerAccountId: string | null
  /** Orca's saved account, or the CLI's own sign-in outside Orca (`system`). */
  source: 'managed' | 'system'
  /** New launches on that host use it. */
  selected: boolean
}

export type HostAccountIdentities = { identities: HostAccountIdentity[] }

/** The same login used on two hosts at once: each host refreshes it, and one of them signs out. */
export function sharedAccountIdentities(
  here: readonly HostAccountIdentity[],
  there: readonly HostAccountIdentity[]
): HostAccountIdentity[] {
  const key = (identity: HostAccountIdentity): string => `${identity.agent}\n${identity.email}`
  const local = new Set(here.map(key))
  return there.filter((identity) => local.has(key(identity)))
}
