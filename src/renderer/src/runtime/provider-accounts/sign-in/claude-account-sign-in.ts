import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { uncodedFailureToastText } from '@/runtime/errors/ipc-error'
import { useAppStore } from '@/store/index'
import { signInClaudeAccountOnHost } from '@/runtime/provider-accounts/sign-in/runtime-host-account-sign-in-client'
import type { RuntimeClientTarget } from '#shared/remote-runtime/host-catalog/runtime-client-target'
import {
  getClaudeAccountErrorDescription,
  isClaudeAccountCancellation
} from '../../../lib/provider-accounts/provider-account-action-errors'
import { beginSignInAttempt } from '../../../lib/provider-accounts/sign-in-retry-toast'
import { openHostAccountSignInSettings } from '../../../lib/provider-accounts/host-account-sign-in-settings'

/** Sign in again on the account's own host: hidden login here, or the host's login whose link and code show
 *  in its AI Accounts section. Toast failures and keep cancellation silent. */
export async function signInToClaudeAccount(
  accountId: string,
  owner: RuntimeClientTarget = { kind: 'local' }
): Promise<boolean> {
  beginSignInAttempt('claude')
  try {
    if (owner.kind === 'environment') {
      openHostAccountSignInSettings(owner, 'accounts-claude')
      await signInClaudeAccountOnHost(owner, accountId)
    } else {
      await window.api.claudeAccounts.reauthenticate({ accountId })
      // Why: the account rows other surfaces read come from settings, which the sign-in rewrote.
      await useAppStore.getState().fetchSettings()
    }
    return true
  } catch (error) {
    if (!isClaudeAccountCancellation(error)) {
      toast.error(
        ...uncodedFailureToastText(
          translate(
            'auto.components.settings.AccountsPane.2743cdc0af',
            'Claude account update failed.'
          ),
          getClaudeAccountErrorDescription(error)
        )
      )
    }
    return false
  }
}
