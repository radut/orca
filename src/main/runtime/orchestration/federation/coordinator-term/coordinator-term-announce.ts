import {
  writeFileDurableSync,
  durableWriteTempPath
} from '../../../../filesystem/durable-file-write'
import { ORCHESTRATION_COORDINATOR_EPOCH_RUNTIME_CAPABILITY } from '../../../../../shared/orchestration/orchestration-runtime-capabilities'
import { COORDINATOR_EPOCH_STALE_ERROR_CODE } from '../../../../../shared/remote-runtime/rpc/coordinator-epoch'
import type { RuntimeRpcResponse } from '../../../../../shared/remote-runtime/rpc/runtime-rpc-envelope'
import type { OrchestrationEnvironmentTransport } from '../environment-transport'
import { selfFenceCoordinator } from './coordinator-term-config'

const ANNOUNCE_TIMEOUT_MS = 5_000

export type CoordinatorTermAnnounceOutcome = 'followed' | 'unaware' | 'unreachable' | 'refused'

export type CoordinatorTermAnnouncement = {
  epoch: number
  finishedAtUnixMs: number
  hosts: { environmentId: string; name: string; outcome: CoordinatorTermAnnounceOutcome }[]
}

/** A host refused this term: a newer leader exists, so this replica stops before doing anything else. */
export function observeCoordinatorTermResponse(response: RuntimeRpcResponse<unknown>): void {
  if (response.ok === false && response.error.code === COORDINATOR_EPOCH_STALE_ERROR_CODE) {
    selfFenceCoordinator(response.error.message)
  }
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
