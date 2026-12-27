// Login switching on the phone: convert an agent's login file into a link, pick the login it
// points at, and turn automatic switching on, all on the host this screen shows.
import { View } from 'react-native'
import { MobileSwitch } from '../components/controls/MobileSwitch'
import type { AgentLoginSlotView } from '../../../src/shared/agent-logins/agent-login-slot-types'
import { ListGroup, ListRow, SectionHeader } from '../components/list/ListGroup'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import type { RpcClient } from '../transport/rpc/rpc-client-contract'
import { agentLoginSubtitle, useMobileAgentLoginSlots } from './use-mobile-agent-login-slots'
import { useAgentLoginSlotEdits } from './use-agent-login-slot-edits'

function SlotGroup({
  slot,
  busy,
  onRun
}: {
  slot: AgentLoginSlotView
  busy: boolean
  onRun: (method: string, params: Record<string, unknown>) => void
}) {
  const t = useMobileTranslation()
  const edits = useAgentLoginSlotEdits(onRun, busy)
  if (!slot.adopted) {
    return (
      <ListGroup>
        <ListRow
          title={t('accounts.loginSlots.convert', 'Let Orca change the {{agent}} account', {
            agent: slot.name
          })}
          subtitle={slot.loginPath ?? undefined}
          subtitleMono
          disabled={busy || slot.unsupported !== undefined}
          onPress={() => onRun('loginSlotsConvert', { agent: slot.agent })}
        />
      </ListGroup>
    )
  }
  return (
    <>
      <ListGroup>
        {slot.logins.map((login) => {
          const selected = login.id === slot.activeLoginId
          return (
            <ListRow
              key={login.id}
              title={
                login.label ||
                t('accounts.loginSlots.accountNumber', 'Account {{n}}', { n: login.ordinal ?? 1 })
              }
              subtitle={agentLoginSubtitle(login, t)}
              selected={selected}
              disabled={busy}
              onPress={
                selected || !login.signedIn
                  ? undefined
                  : () => onRun('loginSlotsSwitch', { agent: slot.agent, loginId: login.id })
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
              onValueChange={(enabled: boolean) =>
                onRun('loginSlotsAutoSwitch', { agent: slot.agent, enabled })
              }
            />
          }
        />
      </ListGroup>
      {edits.overlay}
    </>
  )
}

export function AgentLoginSlotsSection({
  client,
  reloadKey,
  onNotice
}: {
  client: RpcClient | null
  reloadKey: string
  onNotice: (notice: { title: string; message: string }) => void
}) {
  const t = useMobileTranslation()
  const { state, busy, run } = useMobileAgentLoginSlots(client, reloadKey, onNotice)
  if (!state) {
    return null
  }
  // Agents not converted yet show one row to convert; unsupported ones stay off the phone, and
  // Claude and Codex switch inside their own accounts cards.
  const slots = state.slots.filter(
    (slot) => slot.unsupported === undefined && slot.agent !== 'claude' && slot.agent !== 'codex'
  )
  return (
    <View>
      {slots.map((slot) => (
        <View key={slot.agent}>
          <SectionHeader
            title={t('accounts.loginSlots.header', '{{agent}} account switching', {
              agent: slot.name
            })}
          />
          <SlotGroup slot={slot} busy={busy} onRun={run} />
        </View>
      ))}
    </View>
  )
}
