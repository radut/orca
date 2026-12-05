import type { OrcaRuntimeService } from '../../../orca-runtime'
import type {
  JoinablePool,
  JoinablePoolSize
} from '../../../../../shared/orchestration/worker-join/worker-join-contract'
import {
  onDemandSettings,
  poolMode
} from '../../../../../shared/orchestration/worker-join/pool-on-demand-settings'
import {
  planPoolPods,
  type PoolDemand,
  type PoolPlan,
  type PoolPodMember
} from '../../../../../shared/orchestration/worker-join/pool-pod-plan'
import type {
  PoolManagerPod,
  PoolManagerStatus,
  PoolManagerSyncParams,
  PoolManagerSyncResult
} from '../../../../../shared/orchestration/worker-join/pool-manager-contract'
import { WORKER_JOIN_METHODS } from '../../../../../shared/orchestration/worker-join/worker-join-methods'
import { isWorkerFleetOn } from '../../federation/worker-fleet-switch'
import { listJoinablePools } from '../../db/hosts/joinable-pool-store'
import { membersByPod, poolManager } from './pool-pod-members'
import { noteRoomFreed } from '../../hosts/host-placement-wait'
import { freePoolPodWorkspaces } from './pool-pod-free'

export type ControllerRuntime = Pick<
  OrcaRuntimeService,
  'getOrchestrationDb' | 'callOrchestrationWorkerServer' | 'resolveOrchestrationWorkerServer'
>

const TICK_MS = 5_000
/** A start re-asks on every placement try (at least every 15 s); one that stops asking is dropped. */
const DEMAND_TTL_MS = 45_000
const SYNC_TIMEOUT_MS = 30_000

type PoolState = {
  demands: Map<string, PoolDemand & { expiresAtMs: number }>
  status: PoolManagerStatus | null
  disconnectedSince: Map<string, number>
  running: boolean
  freeing: Set<string>
}

const states = new Map<string, PoolState>()
let timer: ReturnType<typeof setInterval> | null = null
let controllerRuntime: ControllerRuntime | null = null

function stateOf(pool: string): PoolState {
  let state = states.get(pool)
  if (!state) {
    state = {
      demands: new Map(),
      status: null,
      disconnectedSince: new Map(),
      running: false,
      freeing: new Set()
    }
    states.set(pool, state)
  }
  return state
}

async function sync(
  runtime: ControllerRuntime,
  managerEnv: string,
  params: PoolManagerSyncParams
): Promise<PoolManagerSyncResult> {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the manager answers its own method's result shape; fields are read defensively below.
  return (await runtime.callOrchestrationWorkerServer(
    managerEnv,
    WORKER_JOIN_METHODS.managerSync,
    params,
    SYNC_TIMEOUT_MS
  )) as PoolManagerSyncResult
}

function podStates(
  result: PoolManagerSyncResult,
  members: Map<string, PoolPodMember>
): PoolManagerPod[] {
  return result.pods.map((pod) => {
    const member = members.get(pod.name)
    const state: PoolManagerPod['state'] =
      pod.phase === 'failed'
        ? 'failed'
        : member?.busy
          ? 'busy'
          : member?.connected
            ? 'idle'
            : pod.problem?.kind === 'no-room'
              ? 'waiting-room'
              : 'starting'
    return { name: pod.name, state, size: pod.size, problem: pod.problem?.message ?? null }
  })
}

/** Volumes of the pool no pod uses and no member will come back to (its host was removed). */
function orphanVolumes(
  result: PoolManagerSyncResult,
  members: Map<string, PoolPodMember>
): string[] {
  const used = new Set(result.pods.flatMap((p) => (p.volume ? [p.volume] : [])))
  return (result.volumes ?? []).filter((v) => !used.has(v) && !members.has(v))
}

async function tickPool(runtime: ControllerRuntime, pool: JoinablePool): Promise<void> {
  const state = stateOf(pool.name)
  const nowMs = Date.now()
  for (const [key, demand] of state.demands) {
    if (demand.expiresAtMs < nowMs) {
      state.demands.delete(key)
    }
  }
  const manager = poolManager(runtime, pool.name)
  const settings = onDemandSettings(pool)
  if (!manager) {
    state.status = {
      connected: false,
      chart: state.status?.chart ?? null,
      pods: [],
      counts: { busy: 0, idle: 0, starting: 0, max: settings.maxPods, queued: state.demands.size },
      lastSyncAt: state.status?.lastSyncAt ?? null,
      lastError: 'The pool manager has not joined yet.'
    }
    return
  }
  const observed = await sync(runtime, manager.environmentId, {
    pool: pool.name,
    create: [],
    delete: [],
    mark: []
  })
  const { byName, envByName } = membersByPod(runtime, pool.name, state.disconnectedSince, nowMs)
  const plan = planPoolPods({
    settings,
    defaultSize: pool.size,
    persistence: pool.persistentStorage === true,
    pods: observed.pods,
    members: byName,
    demands: [...state.demands.values()],
    nowMs
  })
  const freed = await freePods(runtime, state, plan, envByName)
  const deleteVolumes = orphanVolumes(observed, byName)
  const changes =
    plan.create.length +
    plan.delete.length +
    plan.markUsed.length +
    freed.length +
    deleteVolumes.length
  const result = changes
    ? await sync(runtime, manager.environmentId, {
        pool: pool.name,
        create: plan.create,
        delete: plan.delete.map((d) => d.name),
        mark: [
          ...plan.markUsed.map((name) => ({ name, used: true })),
          ...freed.map((name) => ({ name, used: false }))
        ],
        deleteVolumes
      })
    : observed
  await retireDeletedPods(runtime, pool, plan, envByName)
  state.status = {
    connected: true,
    chart: result.chart,
    pods: podStates(result, byName),
    counts: plan.status,
    lastSyncAt: new Date(nowMs).toISOString(),
    lastError: result.errors.length ? result.errors.join('; ') : null
  }
  if (plan.status.idle > 0 && state.demands.size > 0) {
    noteRoomFreed()
  }
}

/** Used pods the plan keeps warm: their worker's workspaces are removed first (once, in the background). */
async function freePods(
  runtime: ControllerRuntime,
  state: PoolState,
  plan: PoolPlan,
  envByName: Map<string, string>
): Promise<string[]> {
  const done: string[] = []
  for (const name of plan.free) {
    const environmentId = envByName.get(name)
    if (!environmentId || state.freeing.has(name)) {
      continue
    }
    state.freeing.add(name)
    try {
      await freePoolPodWorkspaces(runtime, environmentId)
      done.push(name)
    } catch (error) {
      console.warn(
        `[pool-manager] could not clean pod ${name}:`,
        error instanceof Error ? error.message : error
      )
    } finally {
      state.freeing.delete(name)
    }
  }
  return done
}

/** A deleted pod on temporary disk never comes back: its member is retired. With a volume it may. */
async function retireDeletedPods(
  runtime: ControllerRuntime,
  pool: JoinablePool,
  plan: PoolPlan,
  envByName: Map<string, string>
): Promise<void> {
  if (pool.persistentStorage === true) {
    return
  }
  const gone = plan.delete.flatMap(({ name }) => envByName.get(name) ?? [])
  if (gone.length === 0) {
    return
  }
  const { retireJoinedHost } = await import('../joined-worker-removal')
  for (const environmentId of gone) {
    await retireJoinedHost(runtime, environmentId).catch(() => undefined)
  }
}

async function tickAll(runtime: ControllerRuntime): Promise<void> {
  for (const pool of listJoinablePools(runtime.getOrchestrationDb())) {
    if (poolMode(pool) !== 'on-demand') {
      continue
    }
    const state = stateOf(pool.name)
    if (state.running) {
      continue
    }
    state.running = true
    try {
      await tickPool(runtime, pool)
    } catch (error) {
      state.status = {
        ...(state.status ?? {
          connected: false,
          chart: null,
          pods: [],
          counts: { busy: 0, idle: 0, starting: 0, max: onDemandSettings(pool).maxPods, queued: 0 }
        }),
        lastSyncAt: state.status?.lastSyncAt ?? null,
        lastError: error instanceof Error ? error.message : String(error)
      }
    } finally {
      state.running = false
    }
  }
}

/** Starts the reconcile loop of every on-demand pool (coordinator side; idle while the fleet is off). */
export function startOnDemandPools(runtime: OrcaRuntimeService): void {
  controllerRuntime = runtime
  if (timer) {
    return
  }
  timer = setInterval(() => {
    if (isWorkerFleetOn(runtime)) {
      void tickAll(runtime)
    }
  }, TICK_MS)
  timer.unref?.()
}

function kick(): void {
  if (controllerRuntime) {
    void tickAll(controllerRuntime)
  }
}

/** A start waits for a pod of this size in the pool; asked again on each placement try. */
export function requestPoolPod(
  pool: string,
  key: string,
  size: JoinablePoolSize,
  volume: string | null = null
): { queued: boolean } {
  const state = stateOf(pool)
  const nowMs = Date.now()
  const known = state.demands.get(key)
  state.demands.set(key, {
    key,
    size,
    volume,
    sinceMs: known?.sinceMs ?? nowMs,
    expiresAtMs: nowMs + DEMAND_TTL_MS
  })
  if (!known) {
    kick()
  }
  return { queued: (state.status?.counts.queued ?? 0) > 0 }
}

/** The start got its host: its demand is met, whichever pool it waited on. */
export function settlePoolDemand(key: string): void {
  for (const state of states.values()) {
    state.demands.delete(key)
  }
}

export function poolManagerStatus(pool: string): PoolManagerStatus | null {
  return states.get(pool)?.status ?? null
}

/** Forgets a deleted pool's state. */
export function forgetPoolController(pool: string): void {
  states.delete(pool)
}
