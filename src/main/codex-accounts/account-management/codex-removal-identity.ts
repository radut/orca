import type { CodexManagedAccount } from '../../../shared/agent-accounts/managed-account-types'
import { isDefinitiveAbsence } from '../../../shared/errors/definitive-filesystem-absence'
import { assertManagedAccountEmail } from '../../../shared/agent-accounts/managed-account-display-names'
import type { CodexAuthIdentity } from '../credentials/codex-auth-identity'
import { isMissingManagedCodexHome } from '../managed-homes/host-codex-managed-home-ownership'
import type { ManagedHomeRemoval } from '../managed-homes/codex-managed-home-lifecycle'

/** Ownership-checked read of any home, WSL included. */
export type ReadCodexHomeIdentity = (home: string, accountId: string) => Promise<CodexAuthIdentity>
/** Anything but 'removed' when the home could stay on disk with its sign-in. */
export type RemoveCodexHome = (home: string, accountId: string) => Promise<ManagedHomeRemoval>

const CODEX_HOME_UNVERIFIED_MESSAGE =
  "Orca couldn't read this account's Codex folder to check who is signed in there. Nothing was removed; try again."

// Only sign-in files: the history the cleanup keeps may hold the only copy of conversations. A
// home Orca could not confirm it owns may hold another login's, so it gets no delete instruction.
export const codexHomeLeftMessage = (home: string, removal: 'left' | 'refused'): string =>
  removal === 'refused'
    ? `Removed the account, but Orca left ${home} in place because it couldn't confirm that folder belongs to this account. It may hold another sign-in; don't delete anything there unless you know whose it is.`
    : `Removed the account, but Orca could not finish deleting its sign-in from ${home}. Delete auth.json there, but keep history.jsonl, sessions and archived_sessions: they may hold its only conversation copies.`

/** The login the home holds now (a WSL row's saved email can be stale); the saved one only when the
 *  home or its auth.json is provably absent. A login without a readable email refuses. */
export async function codexHomeEmailForRemoval(
  readIdentityFromHome: ReadCodexHomeIdentity,
  account: CodexManagedAccount
): Promise<string> {
  let identity: CodexAuthIdentity
  try {
    identity = await readIdentityFromHome(account.managedHomePath, account.id)
  } catch (error) {
    if (isDefinitiveAbsence(error) || isMissingManagedCodexHome(error)) {
      return account.email
    }
    console.warn('[codex-accounts] Could not read the managed home before removal:', error)
    throw new Error(CODEX_HOME_UNVERIFIED_MESSAGE)
  }
  if (identity.email === null) {
    throw new Error(CODEX_HOME_UNVERIFIED_MESSAGE)
  }
  return identity.email
}

/** A removal naming the email it expects refuses when the home now holds another login. */
export async function assertCodexRemovalEmail(
  deps: { readIdentityFromHome: ReadCodexHomeIdentity },
  account: CodexManagedAccount,
  expectedEmail: string | undefined
): Promise<void> {
  if (expectedEmail !== undefined) {
    const email = await codexHomeEmailForRemoval(deps.readIdentityFromHome, account)
    assertManagedAccountEmail(expectedEmail, () => email)
  }
}

export const removeCodexHome = (
  deps: { removeManagedHome: RemoveCodexHome },
  account: CodexManagedAccount
): Promise<ManagedHomeRemoval> => deps.removeManagedHome(account.managedHomePath, account.id)

/** The removal's reply, saying where a home it couldn't delete was left. */
export function withCodexHomeLeftWarning<T extends object>(
  state: T,
  account: CodexManagedAccount,
  removal: ManagedHomeRemoval
): T | (T & { cleanupWarning: string }) {
  return removal === 'removed'
    ? state
    : { ...state, cleanupWarning: codexHomeLeftMessage(account.managedHomePath, removal) }
}
