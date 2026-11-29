// Login switching on the phone: convert an agent's login file into a link, pick the login it
// points at, and turn automatic switching on, all on the host this screen shows.
import { useCallback, useEffect, useState } from 'react'
import { View } from 'react-native'
import { MobileSwitch } from '../components/controls/MobileSwitch'
import type {
  AgentLoginSlotView,
  AgentLoginSlotsState,
  AgentLoginView
} from '../../../src/shared/agent-logins/agent-login-slot-types'
import { formatUsageLimitResetClock } from '../../../src/shared/agent-session/failures/agent-session-usage-limit'
import { ListGroup, ListRow, SectionHeader } from '../components/list/ListGroup'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import type { RpcClient } from '../transport/rpc/rpc-client-contract'

type Translate = ReturnType<typeof useMobileTranslation>

/** The host's answer, read only when it has the shape this screen draws. */
function slotsState(value: unknown): AgentLoginSlotsState | null {
  return typeof value === 'object' &&
    value !== null &&
    'slots' in value &&
    Array.isArray(value.slots)
    ? { slots: value.slots.filter(isSlot) }
    : null
}

function isSlot(value: unknown): value is AgentLoginSlotView {
  return (
    typeof value === 'object' &&
    value !== null &&
    'agent' in value &&
    typeof value.agent === 'string' &&
    'logins' in value &&
    Array.isArray(value.logins)
  )
}

function loginSubtitle(login: AgentLoginView, t: Translate): string | undefined {
  if (!login.signedIn) {
    return t('accounts.loginSlots.notSignedIn', 'Not signed in yet')
  }
  if ('exhaustedUntil' in login) {
    return typeof login.exhaustedUntil === 'number'
      ? t('accounts.loginSlots.exhaustedUntil', 'Usage used up until {{time}}', {
          time: formatUsageLimitResetClock(login.exhaustedUntil)
        })
      : t('accounts.loginSlots.exhausted', 'Usage used up')
  }
  const used = login.usage.map((window) => `${Math.round(window.usedPercent)}%`).join(' · ')
  return used || undefined
}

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
    <ListGroup>
      {slot.logins.map((login) => {
        const selected = login.id === slot.activeLoginId
        return (
          <ListRow
            key={login.id}
            title={
              login.source === 'original'
                ? t('accounts.loginSlots.original', 'Account from before converting')
                : login.label
            }
            subtitle={loginSubtitle(login, t)}
            selected={selected}
            disabled={busy || !login.signedIn}
            onPress={
              selected
                ? undefined
                : () => onRun('loginSlotsSwitch', { agent: slot.agent, loginId: login.id })
            }
          />
        )
      })}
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
  )
}

export function AgentLoginSlotsSection({
  client,
  reloadKey,
  onNotice
}: {
  client: RpcClient | null
  reloadKey: number
  onNotice: (notice: { title: string; message: string }) => void
}) {
  const t = useMobileTranslation()
  const [state, setState] = useState<AgentLoginSlotsState | null>(null)
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    if (!client) {
      return
    }
    const res = await client.sendRequest('accounts.loginSlots', undefined)
    // An older host has no login switching: the section stays hidden.
    setState(res.ok ? slotsState(res.result) : null)
  }, [client])
  useEffect(() => {
    void load().catch(() => setState(null))
  }, [load, reloadKey])
  if (!state || !client) {
    return null
  }
  const run = (method: string, params: Record<string, unknown>) => {
    setBusy(true)
    void client
      .sendRequest(`accounts.${method}`, params)
      .then((res) => {
        if (res.ok) {
          setState(slotsState(res.result))
        } else {
          onNotice({
            title: t('accounts.loginSlots.failed', 'Could not change the account'),
            message: res.error.message
          })
        }
      })
      .catch((cause: unknown) =>
        onNotice({
          title: t('accounts.loginSlots.failed', 'Could not change the account'),
          message: cause instanceof Error ? cause.message : String(cause)
        })
      )
      .finally(() => setBusy(false))
  }
  // Agents not converted yet show one row to convert; unsupported ones stay off the phone.
  const slots = state.slots.filter((slot) => slot.unsupported === undefined)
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
