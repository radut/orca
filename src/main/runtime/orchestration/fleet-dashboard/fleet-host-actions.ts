import type { OrcaRuntimeService } from '../../orca-runtime'
import {
  moveWorker,
  type WorkerMoveCaller
} from '../../rpc/methods/orchestration/worker/move/worker-move'
import {
  describeSource,
  MOVE_TO_HERE
} from '../../rpc/methods/orchestration/worker/move/worker-move-plan'
import { moveCallerForTask } from '../../rpc/methods/orchestration/worker/move/resume-candidates'
import { COORDINATOR_HOST_ID } from '../../../../shared/orchestration/hosts/host-registry-contract'
import { OrchestrationError } from '../orchestration-error'
import { readServerLease } from '../db/federation/federation-lease-store'
import { drainingHostIds } from '../db/hosts/host-drain-store'
import { noteFleetChanged } from './fleet-event-bus'
import { fleetHostId, requireFleetOwner, type FleetActionContext } from './fleet-owner-gate'

const FLEET_MOVE_CALLER = 'orca:fleet-dashboard'

/** The owner marks a host as about to go away (its silence then means away), or back. */
export async function setFleetHostAway(
  runtime: OrcaRuntimeService,
  params: { host: string; expected: boolean },
  ctx: FleetActionContext
): Promise<{ environmentId: string; awayExpected: boolean }> {
  requireFleetOwner(ctx, params.expected ? 'Marking a host away' : 'Marking a host back')
  const environmentId = await fleetHostId(runtime, params.host)
  if (environmentId === COORDINATOR_HOST_ID) {
    throw new OrchestrationError(
      'invalid_argument',
      'This coordinator cannot be marked away from itself. No effects were applied.',
      { effectsApplied: false }
    )
  }
  const lease = runtime.parts.orchestration
    .getFederationLeases()
    .setAwayExpected(environmentId, params.expected)
  noteFleetChanged()
  return { environmentId, awayExpected: lease.awayExpected }
}

/** Moves one worker at its next turn end, started as its Run's coordinator. */
export async function moveFleetWorker(
  ctx: WorkerMoveCaller & FleetActionContext,
  params: { dispatch: string; to: string }
): Promise<unknown> {
  requireFleetOwner(ctx, 'Moving a worker')
  const { taskId } = describeSource(ctx.runtime, params.dispatch)
  await refuseUnfitTarget(ctx.runtime, params.to)
  const to = params.to === COORDINATOR_HOST_ID ? MOVE_TO_HERE : params.to
  const from = moveCallerForTask(ctx.runtime, taskId, FLEET_MOVE_CALLER)
  const result = await moveWorker({ dispatch: params.dispatch, to, from }, ctx, 'moving')
  noteFleetChanged()
  return result
}

/** A move goes only where placement would send work: never to a draining host or one that is
 *  not live. */
async function refuseUnfitTarget(runtime: OrcaRuntimeService, host: string): Promise<void> {
  const environmentId = await fleetHostId(runtime, host)
  const db = runtime.parts.orchestration.getOrchestrationDb()
  const state =
    environmentId === COORDINATOR_HOST_ID
      ? null
      : (readServerLease(db, environmentId)?.state ?? null)
  const why = drainingHostIds(db).has(environmentId)
    ? 'is draining'
    : state !== null && state !== 'live'
      ? `is ${state}`
      : null
  if (why) {
    throw new OrchestrationError(
      'placement_refused',
      `${host} ${why}, so no worker is moved there. No effects were applied.`,
      { effectsApplied: false }
    )
  }
}
