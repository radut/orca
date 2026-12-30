import { useEffect, useRef, useState } from 'react'
import * as z from 'zod'
import { BellMinus, BellRing } from 'lucide-react-native'
import { salvagedOptional } from '../../../../src/shared/validation/zod-salvage'
import type { ActionSheetAction } from '../../components/sheets/ActionSheetModal'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { bindDeferredRpcOperation, defineRpcOperation } from '../../transport/rpc/rpc-operation'
import { rpcResultVariant } from '../../transport/rpc/rpc-operation-result-reader'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import type { ConnectionState } from '../../transport/connection/connection-state'
import type { MobileSessionTab } from './mobile-session-tabs'

type Mutes = Readonly<Record<string, boolean>>

// Null: a desktop from before per-tab mute, so the phone offers no Mute.
const tabMutesSchema = z
  .looseObject({
    ui: z.looseObject({
      notificationsMutedByTabId: salvagedOptional(
        'notificationsMutedByTabId',
        z.record(z.string(), z.boolean())
      )
    })
  })
  .transform((reply) => reply.ui.notificationsMutedByTabId ?? null)
  .catch(() => null)

const tabMutesRead = bindDeferredRpcOperation(
  defineRpcOperation({
    name: 'ui.tab-notification-mutes-or-skip',
    method: 'ui.get',
    acceptance: 'success-result-or-skip',
    barrier: 'after-caller-barrier',
    read: rpcResultVariant('tab-notification-mutes', tabMutesSchema)
  })
)

const tabMuteSet = bindDeferredRpcOperation(
  defineRpcOperation({
    name: 'ui.set-tab-notification-muted-or-skip',
    method: 'ui.setTabNotificationMuted',
    acceptance: 'success-result-or-skip',
    barrier: 'after-caller-barrier',
    read: rpcResultVariant('tab-notification-mute-set', tabMutesSchema)
  })
)

/** The desktop's mute key: a terminal's owning tab (its pane keys' tab), or the chat tab itself. */
function muteKeyOf(tab: MobileSessionTab | null): string | null {
  if (tab?.type === 'terminal') {
    return tab.parentTabId ?? tab.id
  }
  return tab?.type === 'agent-session' ? tab.id : null
}

/** The menu's Mute/Unmute row for the paired desktop's per-tab notification mute. */
export function useMobileTabNotificationMuteActions(
  client: RpcClient | null,
  connState: ConnectionState,
  tab: MobileSessionTab | null
): ActionSheetAction[] {
  const t = useMobileTranslation()
  const key = muteKeyOf(tab)
  // Kept with the client it was read from, so another host's map is never shown.
  const [read, setRead] = useState<{ client: RpcClient; mutes: Mutes | null } | null>(null)
  const mutes = read && read.client === client ? read.mutes : null
  const queueRef = useRef<Promise<void>>(Promise.resolve())

  useEffect(() => {
    if (!key || !client || connState !== 'connected') {
      return
    }
    let current = true
    void tabMutesRead
      .request(client)
      .then((reply) => {
        const outcome = tabMutesRead.interpret(reply)
        if (current && outcome.accepted) {
          setRead({ client, mutes: outcome.value })
        }
      })
      .catch(() => {})
    return () => {
      current = false
    }
  }, [client, connState, key])

  if (!key || !client || !mutes) {
    return []
  }
  const muted = mutes[key] === true
  return [
    {
      id: 'toggleTabMute',
      label: muted
        ? t('hostScreen.hostScreenOverlays.unmuteNotifications', 'Unmute notifications')
        : t('hostScreen.hostScreenOverlays.muteNotifications', 'Mute notifications'),
      icon: muted ? BellRing : BellMinus,
      disabled: connState !== 'connected',
      onPress: () => {
        queueRef.current = queueRef.current
          .then(async () => {
            const outcome = tabMuteSet.interpret(
              await tabMuteSet.request(client, { tabId: key, muted: !muted })
            )
            if (outcome.accepted && outcome.value) {
              setRead({ client, mutes: outcome.value })
            }
          })
          .catch(() => {})
      }
    }
  ]
}
