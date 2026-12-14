import { FLEET_DASHBOARD_RUNTIME_CAPABILITY } from '../../../shared/orchestration/fleet-dashboard/fleet-dashboard-contract'
import type { RuntimeCapability } from '../../../shared/remote-runtime/protocol/protocol-version'
import { readHostIncarnation } from './host-incarnation'
import { darkSwitchRuntimeCapabilities } from '../construction/dark-switch-runtime-capabilities'

type FleetSettings = { experimentalFleetDashboard?: boolean } | undefined

/** The phone shows its Fleet screen only for a coordinator whose owner turned the page on. */
export function fleetDashboardOn(settings: FleetSettings): boolean {
  return settings?.experimentalFleetDashboard === true
}

export function fleetDashboardCapabilities(settings: FleetSettings): RuntimeCapability[] {
  return fleetDashboardOn(settings) ? [FLEET_DASHBOARD_RUNTIME_CAPABILITY] : []
}

/** Capabilities a setting or dark switch turns on. */
export function switchedRuntimeCapabilities(settings: FleetSettings): RuntimeCapability[] {
  return [...darkSwitchRuntimeCapabilities(), ...fleetDashboardCapabilities(settings)]
}

export function hostIncarnationField(): { hostIncarnation?: string } {
  const hostIncarnation = readHostIncarnation()
  return hostIncarnation ? { hostIncarnation } : {}
}
