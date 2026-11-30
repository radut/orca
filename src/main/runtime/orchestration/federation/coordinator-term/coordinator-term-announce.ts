import {
  writeFileDurableSync,
  durableWriteTempPath
} from '../../../../filesystem/durable-file-write'
import { ORCHESTRATION_COORDINATOR_EPOCH_RUNTIME_CAPABILITY } from '../../../../../shared/orchestration/orchestration-runtime-capabilities'
import {
  COORDINATOR_EPOCH_STALE_ERROR_CODE,
  configuredCoordinatorEpoch
} from '../../../../../shared/remote-runtime/rpc/coordinator-epoch'
import type { RuntimeRpcResponse } from '../../../../../shared/remote-runtime/rpc/runtime-rpc-envelope'
import type { OrchestrationEnvironmentTransport } from '../environment-transport'
import {
  coordinatorLeaseHeld,
  requestCoordinatorLeaseRecheck,
  selfFenceCoordinator
} from './coordinator-term-config'

const ANNOUNCE_TIMEOUT_MS = 5_000

export type CoordinatorTermAnnounceOutcome = 'followed' | 'unaware' | 'unreachable' | 'refused'

export type CoordinatorTermAnnouncement = {
  epoch: number
  finishedAtUnixMs: number
  hosts: { environmentId: string; name: string; outcome: CoordinatorTermAnnounceOutcome }[]
}

function reportedHigherTerm(
  response: RuntimeRpcResponse<unknown>,
  epoch: number
): number | undefined {
  if (response.ok !== false || response.error.code !== COORDINATOR_EPOCH_STALE_ERROR_CODE) {
    return undefined
  }
  const data = response.error.data
  const highest = data && typeof data === 'object' && 'highestEpoch' in data ? data.highestEpoch : 0
  return typeof highest === 'number' && highest > epoch ? highest : undefined
}

/**
 * A host follows a newer term of this identity: stop, unless this replica's lease is still valid. Then either our view
 * of the Lease is behind (split brain) or the host is wrong: the election re-reads the Lease at once and fences us if
 * we lost it; if we still lead, the host's claim is logged as a security warning and changes nothing.
 */
export function observeCoordinatorTermResponse(
  response: RuntimeRpcResponse<unknown>,
  host: string
): void {
  const epoch = configuredCoordinatorEpoch()
  const higher = epoch === undefined ? undefined : reportedHigherTerm(response, epoch)
  if (higher === undefined) {
    return
  }
  if (coordinatorLeaseHeld()) {
    console.warn(
      `[orchestration] SECURITY: host ${host} claims coordinator term ${higher} while this replica holds the lease for term ${epoch}; re-checking the Lease, not stepping down on a host's word.`
    )
    requestCoordinatorLeaseRecheck()
    return
  }
  selfFenceCoordinator(`host ${host} follows term ${higher}`)
}

function announceOutcome(response: RuntimeRpcResponse<unknown>): CoordinatorTermAnnounceOutcome {
  if (response.ok === false) {
    return response.error.code === COORDINATOR_EPOCH_STALE_ERROR_CODE ? 'refused' : 'unreachable'
  }
  const result = response.result
  const capabilities =
    result && typeof result === 'object' && 'capabilities' in result ? result.capabilities : []
  return Array.isArray(capabilities) &&
    capabilities.includes(ORCHESTRATION_COORDINATOR_EPOCH_RUNTIME_CAPABILITY)
    ? 'followed'
    : 'unaware'
}

/**
 * A new leader's first act: tell every paired host its term (any call carries it), so a stale ex-leader is refused
 * by those hosts from now on. Hosts that can't be reached learn the term on their next call.
 */
export async function announceCoordinatorTerm(
  transport: OrchestrationEnvironmentTransport,
  epoch: number,
  announceFile: string | undefined
): Promise<CoordinatorTermAnnouncement> {
  const environments = (await transport.list?.()) ?? []
  const hosts = await Promise.all(
    environments.map(async ({ environmentId, name }) => {
      const outcome = await transport
        .call(environmentId, 'status.get', undefined, ANNOUNCE_TIMEOUT_MS)
        .then(announceOutcome, (): CoordinatorTermAnnounceOutcome => 'unreachable')
      return { environmentId, name, outcome }
    })
  )
  const announcement = { epoch, finishedAtUnixMs: Date.now(), hosts }
  for (const host of hosts.filter((entry) => entry.outcome !== 'followed')) {
    console.warn(
      `[orchestration] Coordinator term ${epoch}: host ${host.name} (${host.environmentId}) is ${host.outcome}`
    )
  }
  if (announceFile) {
    writeFileDurableSync(
      durableWriteTempPath(announceFile),
      announceFile,
      `${JSON.stringify(announcement)}\n`
    )
  }
  return announcement
}
