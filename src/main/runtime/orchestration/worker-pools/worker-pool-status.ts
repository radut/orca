import type { OrcaRuntimeService } from '../../orca-runtime'
import { readWorkerPools } from './worker-pool-config'
import { workerPoolServerLoad } from './worker-pool-placement'
import { readWorkerPoolState } from './worker-pool-state'

export type WorkerPoolStatus = {
  name: string
  maxServers: number
  maxWorkersPerServer: number
  idleSuspendSeconds: number
  servers: {
    instanceId: string
    environmentId: string | null
    state: string
    activeWorkers: number | null
    idleSince: string | null
  }[]
  queue: { queueId: string; queuedAt: string; lastError: string | null }[]
}

/** What each pool holds now: its servers with their load, and the starts waiting for room. */
export function readWorkerPoolStatus(
  runtime: Pick<OrcaRuntimeService, 'getOrchestrationDb' | 'callOrchestrationWorkerServer'>,
  userDataPath: string,
  only?: string
): { pools: WorkerPoolStatus[]; error?: string } {
  const read = readWorkerPools(userDataPath)
  if (!read.ok) {
    return { pools: [], error: read.error }
  }
  const state = readWorkerPoolState(userDataPath)
  const pools = read.pools
    .filter((pool) => only === undefined || pool.name === only)
    .map((pool) => ({
      name: pool.name,
      maxServers: pool.maxServers,
      maxWorkersPerServer: pool.maxWorkersPerServer,
      idleSuspendSeconds: pool.idleSuspendSeconds,
      servers: state.members
        .filter((m) => m.pool === pool.name)
        .map((m) => {
          const load = m.environmentId ? workerPoolServerLoad(runtime, m.environmentId) : null
          return {
            instanceId: m.instanceId,
            environmentId: m.environmentId ?? null,
            state: m.state,
            activeWorkers: load,
            idleSince:
              m.state === 'running' && load === 0 ? new Date(m.lastBusyAt).toISOString() : null
          }
        }),
      queue: state.queue
        .filter((q) => q.pool === pool.name)
        .map((q) => ({
          queueId: q.queueId,
          queuedAt: new Date(q.queuedAt).toISOString(),
          lastError: q.lastError ?? null
        }))
    }))
  return { pools }
}
