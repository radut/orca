import { randomUUID } from 'node:crypto'
import type { FederationLeaseResolution } from '../../../../../../shared/orchestration/federation/federation-lease-contract'
import {
  DispatchLeaseResolveParams,
  ServerLeaseConfirmLostParams,
  ServerLeaseListParams
} from '../../../../../../shared/rpc-contract/orchestration/orchestration-federation-lease-params'
import { OrchestrationError } from '../../../../orchestration/orchestration-error'
import { defineOrchestrationMethod } from '../access/orchestration-method-access'

export const ORCHESTRATION_FEDERATION_LEASE_METHODS = [
  // Every paired server with its lease, if this Orca has work there, and the leases on that work.
  defineOrchestrationMethod({
    name: 'orchestration.serverLeaseList',
    permission: 'workspace',
    params: ServerLeaseListParams,
    access: { kind: 'localOnly', targets: {} },
    handler: async (_params, { runtime }) => {
      const leases = runtime.getFederationLeases().list()
      const paired = await runtime.listOrchestrationWorkerServers().catch(() => [])
      const byId = new Map(leases.servers.map((lease) => [lease.environmentId, lease]))
      const servers = paired.map((server) => ({
        environmentId: server.environmentId,
        name: server.name,
        lease: byId.get(server.environmentId) ?? null,
        dispatchCount: leases.dispatches.filter((d) => d.environmentId === server.environmentId)
          .length
      }))
      const unpaired = leases.servers
        .filter((lease) => !paired.some((server) => server.environmentId === lease.environmentId))
        .map((lease) => ({
          environmentId: lease.environmentId,
          name: lease.environmentName ?? lease.environmentId,
          lease,
          dispatchCount: leases.dispatches.filter((d) => d.environmentId === lease.environmentId)
            .length
        }))
      return { servers: [...servers, ...unpaired], dispatches: leases.dispatches }
    }
  }),
  // The user, or a controller that fenced the server, says it is gone; its work becomes lost.
  defineOrchestrationMethod({
    name: 'orchestration.serverLeaseConfirmLost',
    permission: 'workspace',
    params: ServerLeaseConfirmLostParams,
    access: { kind: 'localOnly', targets: {} },
    handler: async (params, { runtime }) => {
      const server = await runtime.resolveOrchestrationWorkerServer(params.server).catch(() => null)
      const environmentId = server?.environmentId ?? params.server
      const lease = runtime.getFederationLeases().confirmServerLost(environmentId)
      if (!lease) {
        throw new OrchestrationError(
          'lease_not_found',
          `No work of this Orca runs on ${params.server}, so there is no lease to mark lost.`
        )
      }
      return { lease }
    }
  }),
  defineOrchestrationMethod({
    name: 'orchestration.dispatchLeaseResolve',
    permission: 'workspace',
    params: DispatchLeaseResolveParams,
    access: { kind: 'localOnly', targets: {} },
    handler: (params, { runtime }) => {
      const at = new Date().toISOString()
      let resolution: FederationLeaseResolution
      if (params.resolution === 'replaced') {
        if (!params.replacement) {
          throw new OrchestrationError('invalid_argument', 'Missing --replacement')
        }
        resolution = { kind: 'replaced', replacementDispatchId: params.replacement, at }
      } else if (params.resolution === 'moving') {
        resolution = { kind: 'moving', operationId: params.operation ?? randomUUID(), at }
      } else {
        resolution = { kind: params.resolution, at }
      }
      const leases = runtime.getFederationLeases()
      const resolved = leases.resolve(
        params.dispatch,
        resolution,
        params.resolution === 'moving' ? {} : { movingOperationId: params.operation }
      )
      return { resolved, lease: leases.getDispatchLease(params.dispatch) }
    }
  })
]
