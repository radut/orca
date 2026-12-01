import type { RpcContext } from '../../rpc/core'
import { isPersonCaller } from '../../rpc/methods/orchestration/access/worker-approval-access'
import { OrchestrationError } from '../orchestration-error'
import { COORDINATOR_HOST_ID } from '../../../../shared/orchestration/hosts/host-registry-contract'
import type { OrcaRuntimeService } from '../../orca-runtime'

export type FleetActionContext = Pick<
  RpcContext,
  'caller' | 'orchestrationCaller' | 'clientKind' | 'clientCapabilities'
>

/** Fleet actions are the owner's: the Orca app or a paired phone, never the CLI, an agent session
 *  or a paired Orca. */
export function requireFleetOwner(ctx: FleetActionContext, what: string): void {
  if (!isPersonCaller(ctx)) {
    throw new OrchestrationError(
      'forbidden',
      `${what} is done by a person in the Orca app or on a paired phone, not from the CLI, an agent or another Orca. No effects were applied.`,
      { effectsApplied: false }
    )
  }
}

/** A host by name or environment ID; `local` is this coordinator. */
export async function fleetHostId(
  runtime: Pick<OrcaRuntimeService, 'resolveOrchestrationWorkerServer'>,
  host: string
): Promise<string> {
  if (host === COORDINATOR_HOST_ID) {
    return COORDINATOR_HOST_ID
  }
  return (await runtime.resolveOrchestrationWorkerServer(host)).environmentId
}

export const FLEET_FEATURE_OFF = 'feature_off'

type SettingsHost = { requireStore(): { getSettings(): { experimentalFleetDashboard?: boolean } } }

/** The owner's switch for the whole Fleet feature on this coordinator. */
export function isFleetDashboardOn(runtime: SettingsHost): boolean {
  try {
    return runtime.requireStore().getSettings().experimentalFleetDashboard === true
  } catch {
    return false
  }
}

/** Off means off: no reads, streams or actions answer while the owner has the page turned off. */
export function requireFleetDashboardOn(runtime: SettingsHost): void {
  if (!isFleetDashboardOn(runtime)) {
    throw new OrchestrationError(
      FLEET_FEATURE_OFF,
      'The Fleet page is turned off on this coordinator (Settings → Experimental → Fleet). No effects were applied.',
      { effectsApplied: false }
    )
  }
}
