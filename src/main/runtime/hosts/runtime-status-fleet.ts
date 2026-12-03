import { FLEET_DASHBOARD_RUNTIME_CAPABILITY } from '../../../shared/orchestration/fleet-dashboard/fleet-dashboard-contract'
import type { RuntimeCapability } from '../../../shared/remote-runtime/protocol/protocol-version'
import { readHostIncarnation } from './host-incarnation'

type FleetSettings = { experimentalFleetDashboard?: boolean } | undefined

/** The phone shows its Fleet screen only for a coordinator whose owner turned the page on. */
export function fleetDashboardOn(settings: FleetSettings): boolean {
  return settings?.experimentalFleetDashboard === true
}

export function fleetDashboardCapabilities(settings: FleetSettings): RuntimeCapability[] {
  return fleetDashboardOn(settings) ? [FLEET_DASHBOARD_RUNTIME_CAPABILITY] : []
}

export function hostIncarnationField(): { hostIncarnation?: string } {
  const hostIncarnation = readHostIncarnation()
  return hostIncarnation ? { hostIncarnation } : {}
}
