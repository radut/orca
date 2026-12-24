import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import type { ClaudeRateLimitAccountsState } from '../../../../../shared/agent-accounts/managed-account-types'
import { getClaudeAccountLabel } from '@/lib/provider-accounts/claude-account-label'
import {
  getRuntimeSentenceLabel,
  type LocalAccountRuntime
} from '../../../lib/provider-accounts/account-runtime-label'

// Why name the host and account: a sign-in that landed elsewhere must not read as fixing this one.
export function showClaudeSignedInAgainToast(
  next: ClaudeRateLimitAccountsState,
  accountId: string,
  activeAccountId: string | null,
  accountRuntime: LocalAccountRuntime
): void {
  const values = {
    value0: getClaudeAccountLabel(next, accountId),
    value1: getRuntimeSentenceLabel(accountRuntime)
  }
  toast.success(
    translate(
      'accounts.claude.signedInAgain',
      'Signed in again as {{value0}} on {{value1}}.',
      values
    ),
    {
      description:
        activeAccountId === accountId
          ? translate(
              'accounts.claude.signedInAgainRunning',
              'Claude already running on this account uses the new login from its next message.'
            )
          : translate(
              'accounts.claude.signedInAgainNotSelected',
              'Claude already running on this account uses the new login from its next message. New Claude sessions start on {{value0}}, the selected account.',
              { value0: getClaudeAccountLabel(next, activeAccountId) }
            )
    }
  )
}
