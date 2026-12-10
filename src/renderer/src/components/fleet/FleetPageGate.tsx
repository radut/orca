import { lazy, useEffect } from 'react'
import { useAppStore } from '@/store'

const FleetPage = lazy(() => import('./FleetPage'))

/** The Fleet page exists only while its setting is on: turned off (or a stale restored view),
 *  it leaves the page, which ends its stream and reads. */
export function FleetPageGate(): React.JSX.Element | null {
  const enabled = useAppStore((s) => s.settings?.experimentalFleetDashboard === true)
  const settingsLoaded = useAppStore((s) => s.settings !== null && s.settings !== undefined)
  const closeFleetPage = useAppStore((s) => s.closeFleetPage)
  useEffect(() => {
    if (settingsLoaded && !enabled) {
      closeFleetPage()
    }
  }, [closeFleetPage, enabled, settingsLoaded])
  return enabled ? <FleetPage /> : null
}
