import { withLinkedAccountView } from '../../../agent-logins/agent-login-account-view'
import { getAgentLoginSlotRevision } from '../../../agent-logins/agent-login-slot-registry'
import { hasAppEnvironment } from '../../../../shared/app-lifecycle/app-environment'
import { getManagedDataAccountService } from '../../../managed-data-accounts/service'
import type { RuntimeAccountServices } from './runtime-account-controller'
import type {
  ClaudeRateLimitAccountsState,
  CodexRateLimitAccountsState,
  ManagedDataAccountsState
} from '../../../../shared/agent-accounts/managed-account-types'
import type { RateLimitState } from '../../../../shared/agent-usage/rate-limits/rate-limit-types'

export type AccountsSnapshot = {
  loginSlotRevision?: number
  opencode?: ManagedDataAccountsState
  devin?: ManagedDataAccountsState
  claude: ClaudeRateLimitAccountsState
  codex: CodexRateLimitAccountsState
  rateLimits: RateLimitState
}

export async function readRuntimeAccountsSnapshot(
  services: RuntimeAccountServices,
  dataAccounts: () => Pick<AccountsSnapshot, 'opencode' | 'devin'>
): Promise<AccountsSnapshot> {
  const { claudeAccounts, codexAccounts, rateLimits } = services
  let revision = 0
  const changed = (): void => {
    revision++
  }
  const unsubscribers = [claudeAccounts, codexAccounts].map((accounts) =>
    accounts.onAccountRenamed(changed)
  )
  if (hasAppEnvironment()) {
    unsubscribers.push(getManagedDataAccountService().onChanged(changed))
  }
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      const beforeRevision = revision
      const generations = rateLimits.getAccountRefreshGenerations()
      const snapshot = {
        ...dataAccounts(),
        loginSlotRevision: getAgentLoginSlotRevision(),
        claude: withLinkedAccountView('claude', claudeAccounts.listAccounts()),
        codex: withLinkedAccountView('codex', await codexAccounts.listAccounts()),
        rateLimits: await rateLimits.getState()
      }
      const currentGenerations = rateLimits.getAccountRefreshGenerations()
      if (
        beforeRevision === revision &&
        snapshot.loginSlotRevision === getAgentLoginSlotRevision() &&
        generations.every((generation, index) => generation === currentGenerations[index])
      ) {
        return snapshot
      }
    }
    throw new Error('Accounts changed while reading the snapshot. Try again.')
  } finally {
    unsubscribers.forEach((unsubscribe) => unsubscribe())
  }
}
