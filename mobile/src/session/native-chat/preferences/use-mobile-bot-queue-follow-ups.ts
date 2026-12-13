import { useCallback, useSyncExternalStore } from 'react'
import type { RpcClient } from '../../../transport/rpc/rpc-client-contract'
import {
  BOT_FOLLOW_UPS_PREFERENCE,
  mobileNativeChatHostPreference
} from './mobile-native-chat-host-preference'

/** A bot chat follows its host's bot follow-up setting; null when not a bot chat or not reported yet. */
export function useMobileBotQueueFollowUps(
  botHost: RpcClient | null,
  active: boolean
): boolean | null {
  const botPreference = botHost
    ? mobileNativeChatHostPreference(botHost, BOT_FOLLOW_UPS_PREFERENCE)
    : null
  const subscribeBot = useCallback(
    (listener: () => void) =>
      botPreference && active ? botPreference.subscribe(listener) : () => {},
    [botPreference, active]
  )
  return useSyncExternalStore(
    subscribeBot,
    () => botPreference?.getReportedSnapshot() ?? null,
    () => null
  )
}
