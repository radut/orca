// Add a login to an agent's switching list, or remove one, from the phone as desktop does.
import { useState, type ReactNode } from 'react'
import type { AccessibilityActionEvent, AccessibilityActionInfo } from 'react-native'
import { Plus } from 'lucide-react-native'
import type {
  AgentLoginSlotView,
  AgentLoginView
} from '../../../src/shared/agent-logins/agent-login-slot-types'
import { ListRow } from '../components/list/ListGroup'
import { ConfirmModal } from '../components/sheets/ConfirmModal'
import { TextInputModal } from '../components/sheets/TextInputModal'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import { useMobileColors } from '../theme/use-mobile-color-scheme'

const REMOVE_ACTION = 'remove'
// Matches AgentLoginAddParams' label limit.
const LABEL_MAX_LENGTH = 120

type Run = (method: string, params: Record<string, unknown>) => void
type RemoveTarget = { agent: string; login: AgentLoginView; name: string }

export function useAgentLoginSlotEdits(run: Run, busy: boolean) {
  const t = useMobileTranslation()
  const colors = useMobileColors()
  const [adding, setAdding] = useState<AgentLoginSlotView | null>(null)
  const [removing, setRemoving] = useState<RemoveTarget | null>(null)
  const loginName = (login: AgentLoginView) =>
    login.label ||
    t('accounts.loginSlots.accountNumber', 'Account {{n}}', { n: login.ordinal ?? 1 })

  return {
    /** The blue Add account row that ends the agent's logins. */
    addRow: (slot: AgentLoginSlotView): ReactNode => (
      <ListRow
        key="add-login"
        leading={<Plus size={18} color={colors.accentBlue} strokeWidth={2.2} />}
        title={t('accounts.loginSlots.add', 'Add account')}
        accent
        disabled={busy}
        onPress={() => setAdding(slot)}
      />
    ),
    /** Long press removes a login Orca made for switching; saved accounts and the current one stay. */
    rowProps: (
      slot: AgentLoginSlotView,
      login: AgentLoginView
    ): {
      onLongPress?: () => void
      accessibilityActions?: AccessibilityActionInfo[]
      onAccessibilityAction?: (event: AccessibilityActionEvent) => void
    } => {
      if (busy || login.source === 'account' || login.id === slot.activeLoginId) {
        return {}
      }
      const open = () => setRemoving({ agent: slot.agent, login, name: slot.name })
      return {
        onLongPress: open,
        accessibilityActions: [
          { name: REMOVE_ACTION, label: t('accounts.loginSlots.remove', 'Remove account') }
        ],
        onAccessibilityAction: (event) => {
          if (event.nativeEvent.actionName === REMOVE_ACTION) {
            open()
          }
        }
      }
    },
    overlay: (
      <>
        <TextInputModal
          key={adding?.agent ?? 'none'}
          visible={adding !== null}
          title={t('accounts.loginSlots.addTitle', 'Add {{agent}} account', {
            agent: adding?.name ?? ''
          })}
          message={t(
            'accounts.loginSlots.addHint',
            'Orca switches {{agent}} to the new, empty login. Sign in from the agent on the computer to fill it.',
            { agent: adding?.name ?? '' }
          )}
          placeholder={t('accounts.loginSlots.addPlaceholder', 'Name, e.g. Work')}
          submitLabel={t('accounts.loginSlots.addSubmit', 'Add')}
          onSubmit={(label) => {
            const slot = adding
            setAdding(null)
            const trimmed = label.trim().slice(0, LABEL_MAX_LENGTH)
            if (slot && trimmed) {
              run('loginSlotsAdd', { agent: slot.agent, label: trimmed })
            }
          }}
          onCancel={() => setAdding(null)}
        />
        <ConfirmModal
          visible={removing !== null}
          title={t('accounts.loginSlots.removeTitle', 'Remove {{account}}?', {
            account: removing ? loginName(removing.login) : ''
          })}
          message={t(
            'accounts.loginSlots.removeMessage',
            'Orca deletes this saved {{agent}} login from the computer. This cannot be undone.',
            { agent: removing?.name ?? '' }
          )}
          confirmLabel={t('accounts.loginSlots.remove', 'Remove account')}
          destructive
          onConfirm={() => {
            const target = removing
            setRemoving(null)
            if (target) {
              run('loginSlotsRemove', { agent: target.agent, loginId: target.login.id })
            }
          }}
          onCancel={() => setRemoving(null)}
        />
      </>
    )
  }
}
