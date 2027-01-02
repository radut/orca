import { getManagedAccountDisplayName } from '../../../../shared/agent-accounts/managed-account-display-names'
import type { AntigravityAccountUsage } from '../../../../shared/agent-usage/rate-limits/rate-limit-types'
import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'

/** The name a usage-limit resume shows for its account; undefined for the provider's own login. */
export function terminalLimitResumeAccountLabel(
  provider: string,
  accountId: string | null,
  settings: Partial<
    Pick<
      GlobalSettings,
      'claudeManagedAccounts' | 'codexManagedAccounts' | 'managedAccountDisplayNames'
    >
  >,
  antigravityAccounts: readonly AntigravityAccountUsage[] | undefined
): string | undefined {
  if (accountId === null) {
    return undefined
  }
  if (provider === 'claude' || provider === 'codex') {
    const accounts =
      (provider === 'claude' ? settings.claudeManagedAccounts : settings.codexManagedAccounts) ?? []
    const account = accounts.find((candidate) => candidate.id === accountId)
    return account
      ? (getManagedAccountDisplayName(settings.managedAccountDisplayNames, provider, account.id) ??
          account.email)
      : undefined
  }
  if (provider === 'antigravity') {
    const account = antigravityAccounts?.find((candidate) => candidate.accountId === accountId)
    return account?.displayName?.trim() || account?.email || undefined
  }
  return undefined
}
