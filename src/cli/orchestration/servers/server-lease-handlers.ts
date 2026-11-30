import type { CommandHandler } from '../../dispatch/dispatch'
import { printResult } from '../../output/command-result-output'
import { getOptionalStringFlag, getRequiredStringFlag } from '../../arguments/flags'
import type {
  FederationDispatchLease,
  FederationServerLease
} from '../../../shared/orchestration/federation/federation-lease-contract'

type ServerLeaseListResult = {
  servers: {
    environmentId: string
    name: string
    lease: FederationServerLease | null
    dispatchCount: number
  }[]
  dispatches: FederationDispatchLease[]
}

function serverLine(server: ServerLeaseListResult['servers'][number]): string {
  const lease = server.lease
  if (!lease) {
    return `${server.name} (${server.environmentId}) unwatched: no work of this Orca runs there`
  }
  const seen = lease.lastSeenAt ? ` last seen ${lease.lastSeenAt}` : ''
  const lost = lease.state === 'lost' ? ` lost ${lease.lostAt} (${lease.lostReason})` : ''
  const condition = lease.condition
    ? ` [${lease.condition}: re-pair or remove it, or run server-lost]`
    : ''
  return `${server.name} (${server.environmentId}) ${lease.state}${seen}${lost}${condition}, ${server.dispatchCount} dispatch(es)`
}

function dispatchLine(lease: FederationDispatchLease): string {
  const resolution = lease.resolution ? ` resolved ${lease.resolution.kind}` : ''
  const reason = lease.reason ? ` (${lease.reason})` : ''
  return `  ${lease.dispatchId} on ${lease.environmentName ?? lease.environmentId}: ${lease.state}${reason}${resolution}`
}

export const ORCHESTRATION_SERVER_LEASE_HANDLERS: Record<string, CommandHandler> = {
  'orchestration server-list': async ({ client, json }) => {
    const result = await client.call<ServerLeaseListResult>('orchestration.serverLeaseList', {})
    printResult(result, json, (value) => {
      if (value.servers.length === 0) {
        return 'No paired servers.'
      }
      const watched = value.dispatches.filter((lease) => lease.state !== 'live')
      return [
        ...value.servers.map(serverLine),
        ...(watched.length > 0 ? ['Dispatches not live:', ...watched.map(dispatchLine)] : [])
      ].join('\n')
    })
  },

  'orchestration server-lost': async ({ flags, client, json }) => {
    const result = await client.call<{ lease: FederationServerLease }>(
      'orchestration.serverLeaseConfirmLost',
      { server: getRequiredStringFlag(flags, 'server') }
    )
    printResult(
      result,
      json,
      (value) =>
        `${value.lease.environmentName ?? value.lease.environmentId} marked lost; its work is reported lost for re-placement.`
    )
  },

  'orchestration lease-resolve': async ({ flags, client, json }) => {
    const result = await client.call<{ resolved: boolean; lease: FederationDispatchLease | null }>(
      'orchestration.dispatchLeaseResolve',
      {
        dispatch: getRequiredStringFlag(flags, 'dispatch'),
        resolution: getRequiredStringFlag(flags, 'resolution'),
        replacement: getOptionalStringFlag(flags, 'replacement'),
        operation: getOptionalStringFlag(flags, 'operation')
      }
    )
    printResult(result, json, (value) =>
      value.resolved
        ? `Lease of ${value.lease?.dispatchId} resolved: ${value.lease?.resolution?.kind}${
            value.lease?.resolution?.kind === 'moving'
              ? ` (operation ${value.lease.resolution.operationId})`
              : ''
          }`
        : 'Not resolved: the dispatch is unknown or someone else resolved it first.'
    )
  }
}
