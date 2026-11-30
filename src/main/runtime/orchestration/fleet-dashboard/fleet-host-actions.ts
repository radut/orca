import type { OrcaRuntimeService } from '../../orca-runtime'
import {
  moveWorker,
  MOVE_TO_HERE,
  type WorkerMoveCaller
} from '../../rpc/methods/orchestration/worker/move/worker-move'
import { describeSource } from '../../rpc/methods/orchestration/worker/move/worker-move-plan'
import { moveCallerForTask } from '../../rpc/methods/orchestration/worker/move/resume-candidates'
import { COORDINATOR_HOST_ID } from '../../../../shared/orchestration/hosts/host-registry-contract'
import { OrchestrationError } from '../orchestration-error'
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
  const lease = runtime.getFederationLeases().setAwayExpected(environmentId, params.expected)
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
  const to = params.to === COORDINATOR_HOST_ID ? MOVE_TO_HERE : params.to
  const from = moveCallerForTask(ctx.runtime, taskId, FLEET_MOVE_CALLER)
  const result = await moveWorker({ dispatch: params.dispatch, to, from }, ctx, 'moving')
  noteFleetChanged()
  return result
}
