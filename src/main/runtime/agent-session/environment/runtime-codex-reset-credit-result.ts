import type { ClaudeRateLimitAccountsState } from '../../../../shared/agent-accounts/managed-account-types'
import type { CodexResetCreditExpectedScope } from '../../../../shared/agent-accounts/codex/codex-reset-credit-scope'
import type { CodexRateLimitResetOutcome } from '../../../../shared/agent-usage/rate-limits/rate-limit-types'
import type {
  CodexResetCreditConsumeResult,
  CodexResetCreditRejectedBeforeProviderReason
} from '../../../codex-accounts/account-management/codex-account-service-types'
import { readStreamDataAccountsSnapshot } from './runtime-account-snapshot'
import type { AccountsSnapshot } from './runtime-account-services'

export type CodexRateLimitResetRpcResult = {
  scope: CodexResetCreditExpectedScope
  snapshot: AccountsSnapshot
} & (
  | { outcome: CodexRateLimitResetOutcome }
  | {
      status: 'rejectedBeforeProvider'
      retryDisposition: 'discardAttempt'
      reason: CodexResetCreditRejectedBeforeProviderReason
    }
)

export function toCodexRateLimitResetRpcResult(
  result: CodexResetCreditConsumeResult,
  claude: ClaudeRateLimitAccountsState
): CodexRateLimitResetRpcResult {
  // A phone replaces its whole snapshot with this one, so it keeps the OpenCode and Devin profiles.
  const snapshot = {
    ...readStreamDataAccountsSnapshot(),
    claude,
    codex: result.codex,
    rateLimits: result.rateLimits
  }
  if ('status' in result) {
    return {
      status: result.status,
      retryDisposition: result.retryDisposition,
      reason: result.reason,
      scope: result.scope,
      snapshot
    }
  }
  return { outcome: result.outcome, scope: result.scope, snapshot }
}
