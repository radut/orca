import {
  FleetEventsParams,
  FleetHostAwayParams,
  FleetHostDrainParams,
  FleetHostUndrainParams,
  FleetPoolSuspendIdleParams,
  FleetRefreshParams,
  FleetSnapshotParams,
  FleetSubscribeParams,
  FleetWorkerMoveParams
} from '../../../../../shared/rpc-contract/orchestration/orchestration-fleet-dashboard-params'
import {
  defineOrchestrationMethod,
  defineOrchestrationStreamingMethod
} from './access/orchestration-method-access'
import { streamUntilClosed } from './orchestration-stream-until-closed'

const FLEET_EVENTS_DEFAULT = 50

/** The Fleet dashboard: reads from stored state only (no host is asked), and owner-only actions. */
export const ORCHESTRATION_FLEET_DASHBOARD_METHODS = [
  defineOrchestrationMethod({
    name: 'orchestration.fleetSnapshot',
    access: { kind: 'reads', targets: {}, collection: true },
    permission: 'workspace',
    params: FleetSnapshotParams,
    handler: async (_params, { runtime }) => {
      const { readFleetSnapshot } =
        await import('../../../orchestration/fleet-dashboard/fleet-snapshot')
      return readFleetSnapshot(runtime)
    }
  }),
  defineOrchestrationMethod({
    name: 'orchestration.fleetEvents',
    access: { kind: 'reads', targets: {}, collection: true },
    permission: 'workspace',
    params: FleetEventsParams,
    handler: async (params, { runtime }) => {
      const { listFleetEvents } = await import('../../../orchestration/db/fleet/fleet-event-store')
      return {
        events: listFleetEvents(runtime.getOrchestrationDb(), {
          limit: params.limit ?? FLEET_EVENTS_DEFAULT,
          ...(params.before !== undefined ? { before: params.before } : {}),
          ...(params.environmentId !== undefined ? { environmentId: params.environmentId } : {})
        })
      }
    }
  }),
  defineOrchestrationStreamingMethod({
    name: 'orchestration.fleetSubscribe',
    access: { kind: 'reads', targets: {} },
    permission: 'workspace',
    params: FleetSubscribeParams,
    handler: async ({ after }, context, emit) => {
      const { subscribeFleetStream } =
        await import('../../../orchestration/fleet-dashboard/fleet-stream')
      return streamUntilClosed(
        'fleet',
        context,
        () => emit({ type: 'end' }),
        () => subscribeFleetStream(context.runtime.getOrchestrationDb(), emit, after)
      )
    }
  }),
  // The one path that asks hosts: facts for every host now, at most once per window.
  defineOrchestrationMethod({
    name: 'orchestration.fleetRefresh',
    access: { kind: 'reads', targets: {} },
    permission: 'workspace',
    params: FleetRefreshParams,
    handler: async (_params, { runtime }) => {
      const { refreshFleetFacts } =
        await import('../../../orchestration/fleet-dashboard/fleet-refresh')
      return refreshFleetFacts(runtime)
    }
  }),
  defineOrchestrationMethod({
    name: 'orchestration.fleetHostDrain',
    access: { kind: 'localOnly', targets: {} },
    permission: 'workspace',
    params: FleetHostDrainParams,
    handler: async (params, ctx) => {
      const { drainHost } = await import('../../../orchestration/fleet-dashboard/fleet-host-drain')
      return drainHost(ctx.runtime, params, ctx)
    }
  }),
  defineOrchestrationMethod({
    name: 'orchestration.fleetHostUndrain',
    access: { kind: 'localOnly', targets: {} },
    permission: 'workspace',
    params: FleetHostUndrainParams,
    handler: async (params, ctx) => {
      const { undrainHost } =
        await import('../../../orchestration/fleet-dashboard/fleet-host-drain')
      return undrainHost(ctx.runtime, params, ctx)
    }
  }),
  defineOrchestrationMethod({
    name: 'orchestration.fleetHostAway',
    access: { kind: 'localOnly', targets: {} },
    permission: 'workspace',
    params: FleetHostAwayParams,
    handler: async (params, ctx) => {
      const { setFleetHostAway } =
        await import('../../../orchestration/fleet-dashboard/fleet-host-actions')
      return setFleetHostAway(ctx.runtime, params, ctx)
    }
  }),
  defineOrchestrationMethod({
    name: 'orchestration.fleetWorkerMove',
    access: { kind: 'localOnly', targets: { dispatch: 'dispatch' } },
    permission: 'workspace',
    params: FleetWorkerMoveParams,
    handler: async (params, ctx) => {
      const { moveFleetWorker } =
        await import('../../../orchestration/fleet-dashboard/fleet-host-actions')
      return moveFleetWorker(ctx, params)
    }
  }),
  defineOrchestrationMethod({
    name: 'orchestration.fleetPoolSuspendIdle',
    access: { kind: 'localOnly', targets: {} },
    permission: 'workspace',
    params: FleetPoolSuspendIdleParams,
    handler: async (params, ctx) => {
      const { suspendIdlePoolMembers } =
        await import('../../../orchestration/fleet-dashboard/fleet-pool-suspend-idle')
      return suspendIdlePoolMembers(ctx.runtime, params, ctx)
    }
  })
]
