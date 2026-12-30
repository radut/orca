import type { OrcaRuntimeService } from '../../../../../orca-runtime'
import { listRegisteredHosts } from '../../../../../orchestration/hosts/host-registry'
import { withHostFits } from '../../../../../orchestration/hosts/host-fit-inputs'
import { COORDINATOR_HOST_ID } from '../../../../../../../shared/orchestration/hosts/host-registry-contract'
import { fleetRoleRefusal } from '../../../../../../../shared/orchestration/hosts/host-fleet-role-contract'
import { ramLeftMib } from '../../../../../../../shared/orchestration/hosts/host-resource-fit'
import type { WorkerMoveTarget } from '../../../../../../../shared/orchestration/fleet-dashboard/worker-move-targets'
import { MOVE_TO_HERE } from './worker-move-plan'
import { listHostPools } from '../../../../../orchestration/db/hosts/host-pool-store'
import { listJoinablePools } from '../../../../../orchestration/db/hosts/joinable-pool-store'

/** This coordinator and every paired server, each with whether it takes workers (a remote host
 *  does not), its trust and its free RAM; chat moves use them all, worker moves the workers. */
export async function listWorkerMoveTargets(
  runtime: OrcaRuntimeService
): Promise<WorkerMoveTarget[]> {
  const servers = await runtime.parts.orchestration.listOrchestrationWorkerServers().catch(() => [])
  const hosts = await listRegisteredHosts(runtime, { refresh: 'never' }).catch(() => [])
  const known = new Map(
    withHostFits(runtime.parts.orchestration.getOrchestrationDb(), hosts, {}).map((h) => [
      h.environmentId,
      h
    ])
  )
  const view = (id: string, name: string | null, environmentId: string): WorkerMoveTarget => {
    const host = known.get(environmentId)
    if (!host) {
      return { id, name }
    }
    return {
      id,
      name,
      worker: fleetRoleRefusal(host) === null,
      trust: host.trust,
      ramLeftMib: host.fit ? ramLeftMib(host.fit) : null
    }
  }
  return [
    view(MOVE_TO_HERE, null, COORDINATOR_HOST_ID),
    ...servers.map((server) => view(server.environmentId, server.name, server.environmentId))
  ]
}

/** The pools a new worker can start in (`--on pool=<name>`): declared and joinable, by name. */
export function listWorkerStartPools(runtime: Pick<OrcaRuntimeService, 'parts'>): string[] {
  const db = runtime.parts.orchestration.getOrchestrationDb()
  const names = [...listHostPools(db), ...listJoinablePools(db)].map((pool) => pool.name)
  return [...new Set(names)].toSorted((a, b) => a.localeCompare(b))
}
