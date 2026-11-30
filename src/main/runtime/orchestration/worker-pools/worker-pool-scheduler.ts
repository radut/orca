import type { OrcaRuntimeService } from '../../orca-runtime'
import { WorkerStartParams } from '../../../../shared/rpc-contract/orchestration/orchestration-worker-start-params'
import { startRemoteOwnedWorker } from '../federation/remote-owned/remote-owned-start'
import { OrchestrationError } from '../orchestration-error'
import { readWorkerPools, type WorkerPool } from './worker-pool-config'
import { placeOnWorkerPool, workerPoolServerLoad } from './worker-pool-placement'
import {
  readWorkerPoolState,
  serializeWorkerPoolOperation,
  updateWorkerPoolState,
  withMember,
  withoutQueued,
  withQueued,
  type QueuedWorkerPoolStart
} from './worker-pool-state'
import { suspendIdleWorkerPoolMember } from './worker-pool-wake'

const SWEEP_INTERVAL_MS = 15_000

/** Errors that mean the queued start can never run as asked; anything else is retried. */
const FINAL_START_ERRORS = new Set([
  'invalid_argument',
  'not_found',
  'task_not_found',
  'run_not_found'
])

/**
 * The coordinator side of worker pools: every sweep marks busy servers, suspends servers idle past
 * the pool's TTL and starts queued work on servers that have room, oldest first.
 */
export class WorkerPoolScheduler {
  private timer: NodeJS.Timeout | null = null
  private sweeping = false

  constructor(
    private readonly runtime: OrcaRuntimeService,
    private readonly userDataPath: () => string
  ) {}

  start(): void {
    if (this.timer) {
      return
    }
    this.timer = setInterval(() => void this.sweep(), SWEEP_INTERVAL_MS)
    this.timer.unref?.()
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
  }

  async sweep(): Promise<void> {
    if (this.sweeping) {
      return
    }
    this.sweeping = true
    try {
      const read = readWorkerPools(this.userDataPath())
      if (!read.ok || read.pools.length === 0) {
        return
      }
      for (const pool of read.pools) {
        await this.drainQueue(pool).catch((error) => warn(pool, 'queue', error))
        await this.suspendIdle(pool).catch((error) => warn(pool, 'idle suspend', error))
      }
    } finally {
      this.sweeping = false
    }
  }

  private async suspendIdle(pool: WorkerPool): Promise<void> {
    const userDataPath = this.userDataPath()
    const now = Date.now()
    const members = readWorkerPoolState(userDataPath).members.filter(
      (m) => m.pool === pool.name && m.state === 'running' && m.environmentId
    )
    for (const member of members) {
      if (workerPoolServerLoad(this.runtime, member.environmentId!) > 0) {
        await serializeWorkerPoolOperation(async () =>
          updateWorkerPoolState(userDataPath, (s) => withMember(s, { ...member, lastBusyAt: now }))
        )
        continue
      }
      const queued = readWorkerPoolState(userDataPath).queue.some((q) => q.pool === pool.name)
      if (
        !queued &&
        pool.idleSuspendSeconds > 0 &&
        now - member.lastBusyAt >= pool.idleSuspendSeconds * 1000
      ) {
        await suspendIdleWorkerPoolMember(userDataPath, pool, member)
      }
    }
  }

  private async drainQueue(pool: WorkerPool): Promise<void> {
    const userDataPath = this.userDataPath()
    const queue = readWorkerPoolState(userDataPath).queue.filter((q) => q.pool === pool.name)
    for (const entry of queue) {
      const placement = await placeOnWorkerPool(this.runtime, userDataPath, pool)
      if (placement.kind === 'full') {
        await this.note(entry, placement.reason)
        return
      }
      try {
        await startRemoteOwnedWorker(
          this.runtime,
          WorkerStartParams.parse({ ...entry.params, on: placement.environmentId }),
          { runtime: this.runtime },
          entry.requestId
        )
        await this.dequeue(entry)
      } catch (error) {
        const final = error instanceof OrchestrationError && FINAL_START_ERRORS.has(error.code)
        await (final ? this.dequeue(entry) : this.note(entry, String(error)))
        warn(pool, `queued start ${entry.queueId}`, error)
      } finally {
        placement.release()
      }
    }
  }

  private dequeue(entry: QueuedWorkerPoolStart): Promise<unknown> {
    return serializeWorkerPoolOperation(async () =>
      updateWorkerPoolState(this.userDataPath(), (s) => withoutQueued(s, entry.queueId))
    )
  }

  private note(entry: QueuedWorkerPoolStart, lastError: string): Promise<unknown> {
    return serializeWorkerPoolOperation(async () =>
      updateWorkerPoolState(this.userDataPath(), (s) =>
        s.queue.some((q) => q.queueId === entry.queueId)
          ? withQueued(s, { ...entry, lastError })
          : s
      )
    )
  }
}

function warn(pool: WorkerPool, what: string, error: unknown): void {
  console.warn(
    `[worker-pool] ${pool.name} ${what}:`,
    error instanceof Error ? error.message : error
  )
}
