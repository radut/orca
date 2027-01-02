import { BellRing } from 'lucide-react-native'
import { StyleSheet, View } from 'react-native'
import { NavBarButton } from '../components/nav-bar/NavBarButton'
import { CountBadge } from '../components/feedback/CountBadge'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import { useMobileColors } from '../theme/use-mobile-color-scheme'
import { spacing } from '../theme/mobile-theme'
import { useOpenNextNeedsYou } from './use-open-next-needs-you'

/** "Next": opens the next thing waiting on you; see useOpenNextNeedsYou. */
export function MobileNextNeedsYouButton(props: {
  /** How many wait, when the screen already knows; drawn as the button's badge. */
  count?: number
  onNothingWaiting: (message: string) => void
  /** Just before it opens what waits, as a sheet over the session closes first. */
  onOpening?: () => void
}) {
  const t = useMobileTranslation()
  const colors = useMobileColors()
  const { busy, open } = useOpenNextNeedsYou(props.onNothingWaiting, props.onOpening)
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
