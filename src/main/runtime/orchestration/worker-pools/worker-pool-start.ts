import { randomUUID } from 'node:crypto'
import type { OrcaRuntimeService } from '../../orca-runtime'
import type { RpcContext } from '../../rpc/core'
import { WorkerStartParams } from '../../../../shared/rpc-contract/orchestration/orchestration-worker-start-params'
import { OrchestrationError } from '../orchestration-error'
import { startRemoteOwnedWorker } from '../federation/remote-owned/remote-owned-start'
import type { WorkerPool } from './worker-pool-config'
import { placeOnWorkerPool } from './worker-pool-placement'
import {
  readWorkerPoolState,
  serializeWorkerPoolOperation,
  updateWorkerPoolState,
  withQueued
} from './worker-pool-state'

type StartContext = Pick<
  RpcContext,
  'runtime' | 'orchestrationCompatibilityEvidence' | 'orchestrationCaller'
>

export type QueuedWorkerPoolReceipt = {
  queued: { pool: string; queueId: string; position: number; reason: string }
}

/** Places the start on the pool's server, or keeps it in the pool's queue when the pool is full. */
export async function startOnWorkerPool(args: {
  runtime: OrcaRuntimeService
  userDataPath: string
  pool: WorkerPool
  values: Record<string, unknown>
  ctx: StartContext
  requestId: string | undefined
}): Promise<unknown> {
  const { runtime, userDataPath, pool, values, ctx } = args
  const requestId = args.requestId ?? randomUUID()
  const placement = await placeOnWorkerPool(runtime, userDataPath, pool)
  if (placement.kind === 'full') {
    return await queueStart(userDataPath, pool, values, requestId, placement.reason)
  }
  try {
    return await startRemoteOwnedWorker(
      runtime,
      WorkerStartParams.parse({ ...values, on: placement.environmentId }),
      ctx,
      requestId
    )
  } finally {
    placement.release()
  }
}

async function queueStart(
  userDataPath: string,
  pool: WorkerPool,
  values: Record<string, unknown>,
  requestId: string,
  reason: string
): Promise<QueuedWorkerPoolReceipt> {
  if (values.terminal !== undefined || values.retryOf !== undefined) {
    throw new OrchestrationError(
      'worker_pool_full',
      `${reason}. A --terminal or --retry-of start is not queued; try again later. No effects were applied.`,
      { effectsApplied: false }
    )
  }
  return await serializeWorkerPoolOperation(async () => {
    const existing = readWorkerPoolState(userDataPath).queue.find((q) => q.requestId === requestId)
    const queueId = existing?.queueId ?? `pq_${randomUUID().slice(0, 12)}`
    const state = existing
      ? readWorkerPoolState(userDataPath)
      : updateWorkerPoolState(userDataPath, (s) =>
          withQueued(s, {
            pool: pool.name,
            queueId,
            queuedAt: Date.now(),
            requestId,
            params: { ...values, on: pool.name }
          })
        )
    const position =
      state.queue.filter((q) => q.pool === pool.name).findIndex((q) => q.queueId === queueId) + 1
    return {
      queued: {
        pool: pool.name,
        queueId,
        position,
        reason: `${reason}. Queued as ${queueId} (position ${position}); it starts on the first free server. See \`orca orchestration pool-status --pool ${pool.name}\`.`
      }
    }
  })
}
