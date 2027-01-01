// Accounts' Remove: long-press a saved Claude or Codex account, confirm, and the computer deletes its folder.
import { useState, type ReactNode } from 'react'
import type { AccessibilityActionEvent, AccessibilityActionInfo } from 'react-native'
import { MOBILE_ACCOUNT_REMOVE_RUNTIME_CAPABILITY } from '../../../src/shared/remote-runtime/protocol/account-runtime-capabilities'
import { ConfirmModal } from '../components/sheets/ConfirmModal'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import type { Translate } from '../i18n/mobile-i18n'
import { runAccountRequest } from './account-request-runner'
import { useRuntimeCapability } from '../transport/connection/use-runtime-capability'
import type { RpcClient } from '../transport/rpc/rpc-client-contract'
import type { ProviderKey } from './usage/usage-selectors'

type RemovalTarget = { provider: ProviderKey; accountId: string; label: string }

const REMOVE_ACTION = 'remove'

export function useSavedAccountRemoval(input: {
  client: RpcClient | null
  connected: boolean
  hostName: string
  /** Another account change is running, or the rows are not current. */
  blocked: boolean
  onBusyAccountId: (id: string | null) => void
  onRemoved: () => Promise<void>
  onNotice: (notice: { title: string; message: string }) => void
}): {
  /** Long-press and screen-reader action props for one saved account's row. */
  rowProps: (
    provider: ProviderKey,
    accountId: string,
    label: string
  ) => {
    onLongPress?: () => void
    accessibilityActions?: AccessibilityActionInfo[]
    onAccessibilityAction?: (event: AccessibilityActionEvent) => void
  }
  overlay: ReactNode
} {
  const t = useMobileTranslation()
  const supported = useRuntimeCapability(
    input.client,
    input.connected,
    MOBILE_ACCOUNT_REMOVE_RUNTIME_CAPABILITY
  )
  const [target, setTarget] = useState<RemovalTarget | null>(null)
  const removeLabel = t('auto.components.settings.AccountsPane.699680a328', 'Remove account')

  const remove = async (picked: RemovalTarget) => {
    if (!input.client) {
      return
    }
    await runAccountRequest({
      client: input.client,
      busyId: picked.accountId,
      method: picked.provider === 'claude' ? 'accounts.removeClaude' : 'accounts.removeCodex',
      params: { accountId: picked.accountId },
      failedTitle: t('accounts.screen.removeFailed', 'Could not remove account'),
      onBusyAccountId: input.onBusyAccountId,
      onDone: input.onRemoved,
      onNotice: input.onNotice
    })
  }

  return {
    rowProps: (provider, accountId, label) => {
      if (!supported || input.blocked) {
        return {}
      }
      const open = () => setTarget({ provider, accountId, label })
      return {
        onLongPress: open,
        accessibilityActions: [{ name: REMOVE_ACTION, label: removeLabel }],
        onAccessibilityAction: (event) => {
          if (event.nativeEvent.actionName === REMOVE_ACTION) {
            open()
          }
        }
      }
    },
    overlay: (
      <ConfirmModal
        visible={target !== null}
        title={target ? removalTitle(target.provider, t) : ''}
        message={
          target
            ? `${target.label}\n\n${removalMessage(
                target.provider,
                input.hostName ||
                  t(
                    'auto.components.settings.AccountsPane.remoteServerFallback',
                    'the remote server'
                  ),
                t
              )}`
            : undefined
        }
        confirmLabel={removeLabel}
        destructive
        onConfirm={() => {
          const picked = target
          setTarget(null)
          if (picked) {
            void remove(picked)
          }
        }}
        onCancel={() => setTarget(null)}
      />
    )
  }
}

// Desktop Settings' own wording, so both screens say the same thing.
function removalTitle(provider: ProviderKey, t: Translate): string {
  return provider === 'claude'
    ? t('auto.components.settings.AccountsPane.63843e37e2', 'Remove Claude Account?')
    : t('auto.components.settings.AccountsPane.0d47394635', 'Remove Codex Account?')
}

function removalMessage(provider: ProviderKey, host: string, t: Translate): string {
  return provider === 'claude'
    ? t(
        'settings.accounts.claudeRemoveProfile',
        "Orca deletes this account's own Claude folder and the sign-in saved in it on {{host}}. Your System default login and chat history shared with it stay. If it is selected, the next Claude you start uses System default.",
        { host }
      )
    : t(
        'settings.accounts.codexRemoveHome',
        "Orca deletes this account's Codex folder on {{host}}, including its sign-in and MCP logins. This cannot be undone. If it is selected, the next Codex you start uses System default.",
        { host }
      )
}
