import type { OrcaRuntimeService } from '../../../orca-runtime'
import type { PoolPodMember } from '../../../../../shared/orchestration/worker-join/pool-pod-plan'
import { listActiveHostWork } from '../../db/hosts/host-load'
import { activePoolMembers, type StoredJoinedWorker } from '../joined-worker-store'
import { coordinatorWorkerTunnels } from '../worker-join-wiring'
import { isPoolManagerHost } from './pool-manager-hosts'

type MembersRuntime = Pick<OrcaRuntimeService, 'getOrchestrationDb'>

export function isConnected(worker: StoredJoinedWorker): boolean {
  return coordinatorWorkerTunnels()?.isConnected(worker.tunnelId) ?? false
}

/** The connected manager of the pool, if it joined. */
export function poolManager(runtime: MembersRuntime, pool: string): StoredJoinedWorker | null {
  const db = runtime.getOrchestrationDb()
  return (
    activePoolMembers(db, pool).find(
      (w) => isPoolManagerHost(db, w.environmentId) && isConnected(w)
    ) ?? null
  )
}

function parseSqlTime(value: unknown): number | null {
  if (typeof value !== 'string' || !value) {
    return null
  }
  const ms = Date.parse(value.includes('T') ? value : `${value.replace(' ', 'T')}Z`)
  return Number.isFinite(ms) ? ms : null
}

/** The latest state change or progress report of the work running there. */
function lastActivityMs(runtime: MembersRuntime, environmentId: string): number | null {
  const row = runtime
    .getOrchestrationDb()
    .db.prepare(
      `SELECT MAX(updated_at) AS u, MAX(progress_updated_at) AS p FROM remote_dispatches
       WHERE environment_id = ? AND task_settled_here = 0
         AND (worker_state IS NULL OR worker_state NOT IN ('succeeded', 'failed', 'stopped', 'abandoned'))`
    )
    .get(environmentId)
  const times = [parseSqlTime(row?.u), parseSqlTime(row?.p)].filter((t): t is number => t !== null)
  return times.length ? Math.max(...times) : null
}

/** The pool's pod members by pod name; `disconnectedSince` keeps when each was first seen gone. */
export function membersByPod(
  runtime: MembersRuntime,
  pool: string,
  disconnectedSince: Map<string, number>,
  nowMs: number
) {
  const db = runtime.getOrchestrationDb()
  const byName = new Map<string, PoolPodMember>()
  const envByName = new Map<string, string>()
  for (const worker of activePoolMembers(db, pool)) {
    if (isPoolManagerHost(db, worker.environmentId)) {
      continue
    }
    const connected = isConnected(worker)
    if (connected) {
      disconnectedSince.delete(worker.environmentId)
    } else if (!disconnectedSince.has(worker.environmentId)) {
      disconnectedSince.set(worker.environmentId, nowMs)
    }
    byName.set(worker.name, {
      connected,
      disconnectedSinceMs: disconnectedSince.get(worker.environmentId) ?? null,
      busy: listActiveHostWork(db, worker.environmentId).length > 0,
      lastActivityMs: lastActivityMs(runtime, worker.environmentId)
    })
    envByName.set(worker.name, worker.environmentId)
  }
  return { byName, envByName }
}
