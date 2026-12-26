import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { ClaudeManagedAccount } from '../../../shared/agent-accounts/managed-account-types'
import { parseClaudeOAuthCredentialsJson } from '../../rate-limits/providers/claude/claude-oauth-credentials'
import {
  claudeStateFileAsync,
  readClaudeFolderLoginAsync,
  type ClaudeFolderLogin
} from '../sign-in/claude-account-folder'
import { isClaudeFolderLoginForAccount } from './observed-claude-managed-login'

/** What an account folder holds now, e.g. after /login in a terminal running on that account. */
export type ClaudeFolderObservation = {
  login: ClaudeFolderLogin | null
  credentialsWrittenAt: number
  renewable: boolean
}

export const isSignedOutClaudeAccount = (account: ClaudeManagedAccount): boolean =>
  account.signedOutAt !== undefined && account.lastAuthenticatedAt <= account.signedOutAt

/** Null where the login lives elsewhere (macOS Keychain) or the file is unreadable. */
export async function readClaudeFolderCredentialsState(
  home: string
): Promise<Pick<ClaudeFolderObservation, 'credentialsWrittenAt' | 'renewable'> | null> {
  const file = join(home, '.credentials.json')
  try {
    const [{ mtimeMs }, raw] = await Promise.all([stat(file), readFile(file, 'utf8')])
    const read = parseClaudeOAuthCredentialsJson(raw, 'credentials-file')
    return { credentialsWrittenAt: Math.floor(mtimeMs), renewable: read.hasRefreshableCredentials }
  } catch {
    return null
  }
}

/** A renewable login for the same account written after its sign-out is its new sign-in; null when none changed. */
export function applyObservedClaudeRelogins(
  accounts: readonly ClaudeManagedAccount[],
  observed: ReadonlyMap<string, ClaudeFolderObservation>
): { accounts: ClaudeManagedAccount[]; signedIn: string[] } | null {
  const signedIn: string[] = []
  const next = accounts.map((account) => {
    const seen = observed.get(account.id)
    if (
      !seen?.renewable ||
      !seen.login ||
      !isSignedOutClaudeAccount(account) ||
      seen.credentialsWrittenAt <= (account.signedOutAt ?? Infinity) ||
      !isClaudeFolderLoginForAccount(accounts, account, seen.login)
    ) {
      return account
    }
    signedIn.push(account.id)
    const { signedOutAt: _signedOut, ...rest } = account
    return { ...rest, lastAuthenticatedAt: seen.credentialsWrittenAt }
  })
  return signedIn.length ? { accounts: next, signedIn } : null
}

// Why: /login in a terminal on a managed account writes its folder without Orca's sign-in.
export async function recordObservedClaudeRelogins(
  store: { getSettings: () => { claudeManagedAccounts: readonly ClaudeManagedAccount[] } },
  selection: { saveSettings: (patch: { claudeManagedAccounts: ClaudeManagedAccount[] }) => void },
  rateLimits: { evictInactiveClaudeCache: (id: string) => void },
  router: { accountHome: (id: string) => string }
): Promise<void> {
  const observed = new Map<string, ClaudeFolderObservation>()
  const signedOut = store
    .getSettings()
    .claudeManagedAccounts.filter(
      (account) => account.managedAuthRuntime !== 'wsl' && isSignedOutClaudeAccount(account)
    )
  await Promise.allSettled(
    signedOut.map(async (account) => {
      const home = router.accountHome(account.id)
      const credentials = await readClaudeFolderCredentialsState(home)
      if (credentials) {
        const login = await readClaudeFolderLoginAsync(await claudeStateFileAsync(home))
        observed.set(account.id, { login, ...credentials })
      }
    })
  )
  const next = observed.size
    ? applyObservedClaudeRelogins(store.getSettings().claudeManagedAccounts, observed)
    : null
  if (!next) {
    return
  }
  try {
    selection.saveSettings({ claudeManagedAccounts: next.accounts })
  } catch (error) {
    console.warn('[claude-accounts] Could not save an observed sign-in:', error)
    return
  }
  for (const id of next.signedIn) {
    rateLimits.evictInactiveClaudeCache(id)
  }
}
