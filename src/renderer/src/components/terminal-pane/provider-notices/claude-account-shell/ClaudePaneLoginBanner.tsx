import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { signInToClaudeAccount } from '@/runtime/provider-accounts/sign-in/claude-account-sign-in'
import { queueClaudeRestarts } from '@/lib/provider-accounts/claude-account-switch-prompt'
import { PaneTopWarningBanner } from '../../appearance/pane-top-banner/PaneTopWarningBanner'
import { openTerminalBesideTab } from '../../context-menu/open-terminal-beside-tab'
import { useClaudePaneLogin } from './use-claude-pane-login'

/** Says when Claude in this pane can't use its login as the host's selection expects, and offers the fix. */
export function ClaudePaneLoginBanner({
  ptyId,
  tabId,
  leafId
}: {
  ptyId: string
  tabId: string
  leafId: string
}): React.JSX.Element | null {
  const t = useTranslate()
  const view = useClaudePaneLogin(tabId, leafId)
  const [dismissed, setDismissed] = useState<string | null>(null)
  const [signingIn, setSigningIn] = useState(false)
  const login = view?.login
  if (!view || !login || login.kind === 'signedIn') {
    return null
  }
  // Why keyed by what it says: a later state (expired → signed in on another account) shows again.
  const key = `${login.kind}:${view.accountLabel}:${view.selectedLabel}`
  if (dismissed === key) {
    return null
  }
  const values = { account: view.accountLabel, selected: view.selectedLabel }
  const dismiss = () => setDismissed(key)
  if (login.kind === 'expired') {
    return (
      <PaneTopWarningBanner
        title={t(
          'terminal.claudePaneLogin.expired',
          'Claude here runs on {{account}}, whose login expired. Sign in again to keep using it here.',
          values
        )}
        primaryAction={
          <Button
            type="button"
            variant="outline"
            size="xs"
            disabled={signingIn}
            onClick={() => {
              setSigningIn(true)
              void signInToClaudeAccount(login.accountId, view.owner).finally(() =>
                setSigningIn(false)
              )
            }}
          >
            {t('accounts.claude.signInAgain', 'Sign in again')}
          </Button>
        }
        onDismiss={dismiss}
      />
    )
  }
  if (login.kind === 'wrongAccount') {
    return (
      <PaneTopWarningBanner
        title={t(
          'terminal.claudePaneLogin.wrongAccount',
          'Claude here keeps {{account}}. New Claude sessions start on {{selected}}.',
          values
        )}
        primaryAction={
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => {
              queueClaudeRestarts([ptyId])
              dismiss()
            }}
          >
            {t('terminal.claudePaneLogin.moveAndResume', 'Move to {{selected}} and resume', values)}
          </Button>
        }
        onDismiss={dismiss}
      />
    )
  }
  return (
    <PaneTopWarningBanner
      title={t(
        'terminal.claudePaneLogin.needsRestart',
        "Claude here uses a config folder that isn't one of Orca's accounts, so it ignores {{selected}}. Start Claude in a new terminal to use it.",
        values
      )}
      primaryAction={
        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={() => openTerminalBesideTab(tabId)}
        >
          {t('terminal.paneTopBanner.openNewTerminal', 'Open new terminal')}
        </Button>
      }
      onDismiss={dismiss}
    />
  )
}
