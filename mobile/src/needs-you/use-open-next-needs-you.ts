import { useEffect, useState } from 'react'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import { useRpcClientContext } from '../transport/connection/client-context'
import { useOpenNotificationRoute } from '../notifications/navigation/use-open-notification-route'
import {
  openablePhoneNeedsYou,
  phoneNeedsYouTarget,
  readPhoneNeedsYou,
  takeNextPhoneNeedsYou
} from './phone-needs-you'

/** Opens the next agent, item or request waiting on you on any connected computer, oldest first. */
export function useOpenNextNeedsYou(
  onNothingWaiting: (message: string) => void,
  onOpening?: () => void
) {
  const t = useMobileTranslation()
  const ctx = useRpcClientContext()
  const openRoute = useOpenNotificationRoute()
  const [busy, setBusy] = useState(false)
  const open = async () => {
    setBusy(true)
    try {
      const next = takeNextPhoneNeedsYou(await readPhoneNeedsYou(ctx.getAllClients()))
      const target = next ? phoneNeedsYouTarget(next) : null
      if (target) {
        onOpening?.()
        openRoute(target)
      } else {
        onNothingWaiting(t('needsYou.nothingWaiting', 'Nothing waiting on you'))
      }
    } finally {
      setBusy(false)
    }
  }
  return { busy, open }
}

/** How many wait across connected computers, read each time `readKey` changes while enabled. */
export function usePhoneNeedsYouCount(enabled: boolean, readKey: number): number {
  const ctx = useRpcClientContext()
  const [count, setCount] = useState(0)
  useEffect(() => {
    if (!enabled) {
      return
    }
    let live = true
    void readPhoneNeedsYou(ctx.getAllClients()).then((entries) => {
      if (live) {
        setCount(openablePhoneNeedsYou(entries).length)
      }
    })
    return () => {
      live = false
    }
  }, [ctx, enabled, readKey])
  return count
}
