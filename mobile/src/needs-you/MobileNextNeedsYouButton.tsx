import { useState } from 'react'
import { BellRing } from 'lucide-react-native'
import { StyleSheet, View } from 'react-native'
import { NavBarButton } from '../components/nav-bar/NavBarButton'
import { CountBadge } from '../components/feedback/CountBadge'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import { useMobileColors } from '../theme/use-mobile-color-scheme'
import { spacing } from '../theme/mobile-theme'
import { useRpcClientContext } from '../transport/connection/client-context'
import { useOpenNotificationRoute } from '../notifications/navigation/use-open-notification-route'
import { phoneNeedsYouTarget, readPhoneNeedsYou, takeNextPhoneNeedsYou } from './phone-needs-you'

/** "Next": opens the next agent, item or request waiting on you on any connected computer, oldest first. */
export function MobileNextNeedsYouButton(props: {
  /** How many wait, when the screen already knows; drawn as the button's badge. */
  count?: number
  onNothingWaiting: (message: string) => void
}) {
  const t = useMobileTranslation()
  const colors = useMobileColors()
  const ctx = useRpcClientContext()
  const openRoute = useOpenNotificationRoute()
  const [busy, setBusy] = useState(false)
  const open = async () => {
    setBusy(true)
    try {
      const next = takeNextPhoneNeedsYou(await readPhoneNeedsYou(ctx.getAllClients()))
      const target = next ? phoneNeedsYouTarget(next) : null
      if (target) {
        openRoute(target)
      } else {
        props.onNothingWaiting(t('needsYou.nothingWaiting', 'Nothing waiting on you'))
      }
    } finally {
      setBusy(false)
    }
  }
  return (
    <View>
      <NavBarButton
        icon={BellRing}
        accessibilityLabel={t('needsYou.next', 'Next that needs you')}
        busy={busy}
        disabled={busy}
        onPress={() => void open()}
      />
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <CountBadge count={props.count ?? 0} ringColor={colors.bgBase} style={styles.badge} />
      </View>
    </View>
  )
}

// Over the button's top-right corner.
const styles = StyleSheet.create({
  badge: { position: 'absolute', top: -spacing.xs, right: -spacing.xs }
})
