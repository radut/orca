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

/** After an add or a switch: `switched` names the account the next Claude launch leaves. */
export function showClaudeAccountUpdatedToast(
  switched: { before: ClaudeRateLimitAccountsState; previousActiveAccountId: string | null } | null,
  after: { next: ClaudeRateLimitAccountsState; nextActiveAccountId: string | null }
): void {
  toast.info(
    translate('auto.components.settings.AccountsPane.f921d32606', 'Claude account updated.'),
    {
      description: switched
        ? translate(
            'accounts.claude.nextLaunch',
            '{{value0}} → {{value1}}. The next Claude terminal you start uses it. Running Claude terminals keep their account.',
            {
              value0: getClaudeAccountLabel(switched.before, switched.previousActiveAccountId),
              value1: getClaudeAccountLabel(after.next, after.nextActiveAccountId)
            }
          )
        : translate(
            'accounts.claude.added',
            'Account added. Select it to use it for the next Claude you start.'
          )
    }
  )
}
