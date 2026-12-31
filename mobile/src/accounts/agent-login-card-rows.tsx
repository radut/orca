// Inside the phone's Claude or Codex accounts card: Convert before, and after it the accounts kept
// only by the switching record, plus "Change account when usage runs out". The card's own rows
// (one per saved email) are the switcher.
import { MobileSwitch } from '../components/controls/MobileSwitch'
import { ListRow } from '../components/list/ListGroup'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import type { RpcClient } from '../transport/rpc/rpc-client-contract'
import { agentLoginSubtitle, useMobileAgentLoginSlots } from './use-mobile-agent-login-slots'
import { useAgentLoginSlotEdits } from './use-agent-login-slot-edits'
import { AccountUsageDetail } from './usage/AccountUsageDetail'
import type { ProviderRateLimits } from './accounts-snapshot'

export function AgentLoginCardRows({
  agent,
  client,
  reloadKey,
  savedAccountIds,
  activeUsage,
  now,
  onNotice,
  onChanged
}: {
  agent: 'claude' | 'codex'
  client: RpcClient | null
  reloadKey: string
  savedAccountIds: readonly string[]
  activeUsage: ProviderRateLimits | null
  now: number
  onNotice: (notice: { title: string; message: string }) => void
  onChanged: () => void
}) {
  const t = useMobileTranslation()
  const { state, busy, run } = useMobileAgentLoginSlots(client, reloadKey, onNotice, onChanged)
  const edits = useAgentLoginSlotEdits(run, busy)
  const slot = state?.slots.find((entry) => entry.agent === agent)
  if (!slot || slot.unsupported !== undefined) {
    return null
  }
  if (!slot.adopted) {
    return (
      <ListRow
        title={t('accounts.loginSlots.convert', 'Let Orca change the {{agent}} account', {
          agent: slot.name
        })}
        subtitle={
          agent === 'claude'
            ? t(
                'accounts.loginSlots.convertHelpClaude',
                'Chats move to the selected account, and running terminals use it from their next request. The account Claude Code shows refreshes when it restarts.'
              )
            : t(
                'accounts.loginSlots.convertHelp',
                'Chats move to the selected account; terminals pick it up when the agent restarts.'
              )
        }
        disabled={busy}
        onPress={() => run('loginSlotsConvert', { agent })}
      />
    )
  }
  const kept = slot.logins.filter((login) => !savedAccountIds.includes(login.id))
  return (
    <>
      {kept.map((login) => {
        const selected = login.id === slot.activeLoginId
        return (
          <ListRow
            key={login.id}
            title={
              login.label ||
              t('accounts.loginSlots.accountNumber', 'Account {{n}}', { n: login.ordinal ?? 1 })
            }
            subtitle={selected && activeUsage ? undefined : agentLoginSubtitle(login, t)}
            detail={
              login.signedIn ? (
                <AccountUsageDetail usage={selected ? activeUsage : null} now={now} />
              ) : undefined
            }
            selected={selected}
            disabled={busy}
            onPress={
              selected || !login.signedIn
                ? undefined
                : () => run('loginSlotsSwitch', { agent, loginId: login.id })
            }
            {...edits.rowProps(slot, login)}
          />
        )
      })}
      {edits.addRow(slot)}
      <ListRow
        title={t('accounts.loginSlots.autoSwitch', 'Change account when usage runs out')}
        accessory={
          <MobileSwitch
            value={slot.autoSwitch}
            disabled={busy}
            accessibilityLabel={t(
              'accounts.loginSlots.autoSwitch',
              'Change account when usage runs out'
            )}
            onValueChange={(enabled: boolean) => run('loginSlotsAutoSwitch', { agent, enabled })}
          />
        }
      />
      {edits.overlay}
    </>
  )
}
