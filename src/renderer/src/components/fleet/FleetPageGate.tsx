import { lazy, useEffect } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { appStoreActions } from '@/store/actions'

const FleetPage = lazy(() => import('./FleetPage'))

/** The Fleet page exists only while its setting is on: turned off (or a stale restored view),
 *  it leaves the page, which ends its stream and reads. */
export function FleetPageGate(): React.JSX.Element | null {
  const enabled = useAppStoreKey(
    'settings',
    (settings) => settings?.experimentalFleetDashboard === true
  )
  const settingsLoaded = useAppStoreKey(
    'settings',
    (settings) => settings !== null && settings !== undefined
  )
  const closeFleetPage = appStoreActions.closeFleetPage
  useEffect(() => {
    if (settingsLoaded && !enabled) {
      closeFleetPage()
    }
  }, [closeFleetPage, enabled, settingsLoaded])
  return enabled ? <FleetPage /> : null
}
