import type { CommandHandler } from '../../dispatch/dispatch'
import { printResult } from '../../output/command-result-output'
import { getOptionalStringFlag } from '../../arguments/flags'

type PoolStatus = {
  pools: {
    name: string
    maxServers: number
    maxWorkersPerServer: number
    servers: {
      instanceId: string
      state: string
      activeWorkers: number | null
      idleSince: string | null
    }[]
    queue: { queueId: string; queuedAt: string; lastError: string | null }[]
  }[]
  error?: string
}

function formatPools(result: PoolStatus): string {
  if (result.error) {
    return result.error
  }
  if (result.pools.length === 0) {
    return 'No worker pools are declared.'
  }
  return result.pools
    .flatMap((pool) => [
      `${pool.name}: ${pool.servers.length}/${pool.maxServers} servers, ${pool.maxWorkersPerServer} worker(s) each, ${pool.queue.length} queued`,
      ...pool.servers.map(
        (s) =>
          `  ${s.instanceId} ${s.state}${s.activeWorkers === null ? '' : ` workers=${s.activeWorkers}`}${s.idleSince ? ` idle since ${s.idleSince}` : ''}`
      ),
      ...pool.queue.map(
        (q) => `  queued ${q.queueId} since ${q.queuedAt}${q.lastError ? ` (${q.lastError})` : ''}`
      )
    ])
    .join('\n')
}

export const ORCHESTRATION_POOL_HANDLERS: Record<string, CommandHandler> = {
  'orchestration pool-status': async ({ flags, client, json }) => {
    const result = await client.call<PoolStatus>('orchestration.workerPoolStatus', {
      pool: getOptionalStringFlag(flags, 'pool')
    })
    printResult(result, json, formatPools)
  }
}
