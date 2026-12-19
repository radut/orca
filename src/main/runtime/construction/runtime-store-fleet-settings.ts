import type { GlobalSettings } from '../../../shared/settings/global-settings-types'

/** The fleet switches the runtime reads from settings. */
export type RuntimeStoreFleetSettings = {
  // The Fleet page's switch: fleet RPCs, the fleet log and drains act only while it is on.
  experimentalFleetDashboard?: GlobalSettings['experimentalFleetDashboard']
  // The worker fleet's switch: leases, wake holds, moves, placement and logins act only while it is on.
  experimentalWorkerFleet?: GlobalSettings['experimentalWorkerFleet']
  // A worker host's opt-in to computer use for placed work; read by status.get.
  fleetOfferComputerUse?: GlobalSettings['fleetOfferComputerUse']
}
