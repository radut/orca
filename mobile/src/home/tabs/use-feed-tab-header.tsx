import { Settings } from 'lucide-react-native'
import { NavBarButton } from '../../components/nav-bar/NavBarButton'
import { MobileNextNeedsYouButton } from '../../needs-you/MobileNextNeedsYouButton'
import { TransientToast, useTransientToast } from '../../components/feedback/TransientToast'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import type { MobileHomeData } from '../use-mobile-home-data'
import { MobileHomeTabHeader, useMobileHomeTabTitle } from './MobileHomeTabHeader'

/** Feed's header (next-needs-you + Settings) and the toast it raises when nothing is waiting. */
export function useFeedTabHeader(props: {
  data: MobileHomeData
  bottomInset: number
  onOpenSettings: () => void
}) {
  const t = useMobileTranslation()
  const nextToast = useTransientToast()
  const tabTitle = useMobileHomeTabTitle()
  // Settings lives here only, so it shows on every Feed state, pairing and loading included.
  const header = (
    <MobileHomeTabHeader
      title={t('home.tabs.feed', 'Feed')}
      tabTitle={tabTitle}
      trailing={
        <>
          <MobileNextNeedsYouButton
            count={props.data.agentsNeedingYou.length + props.data.bots.needsYou}
            onNothingWaiting={nextToast.showToast}
          />
          <NavBarButton
            icon={Settings}
            accessibilityLabel={t('common.settings', 'Settings')}
            onPress={props.onOpenSettings}
          />
        </>
      }
    />
  )
  const toast = <TransientToast message={nextToast.message} bottomInset={props.bottomInset} />
  return { header, toast, tabTitle }
}
