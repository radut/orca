import { randomUUID } from 'node:crypto'
import type { OrcaRuntimeService } from '../../orca-runtime'
import type { WorkerPool } from './worker-pool-config'
import { countActiveWorkOnServer } from './worker-pool-load'
import {
  readWorkerPoolState,
  serializeWorkerPoolOperation,
  updateWorkerPoolState,
  withMember,
  withoutMember,
  type WorkerPoolMember
} from './worker-pool-state'
import { createPoolServer, resumePoolServer, WorkerPoolCapacityError } from './worker-pool-recipe'

const REACHABLE_TIMEOUT_MS = 5_000

export type WorkerPoolPlacement =
  | {
      kind: 'server'
      environmentId: string
      how: 'existing' | 'resumed' | 'created'
      release: () => void
    }
  | { kind: 'full'; reason: string }

type PlacementRuntime = Pick<
  OrcaRuntimeService,
  'getOrchestrationDb' | 'callOrchestrationWorkerServer'
>

/** Starts this process placed but the server has not answered yet; the DB does not show them. */
const inFlight = new Map<string, number>()

function hold(environmentId: string): () => void {
  inFlight.set(environmentId, (inFlight.get(environmentId) ?? 0) + 1)
  let released = false
  return () => {
    if (!released) {
      released = true
      inFlight.set(environmentId, Math.max(0, (inFlight.get(environmentId) ?? 1) - 1))
    }
  }
}

export function workerPoolServerLoad(runtime: PlacementRuntime, environmentId: string): number {
  return (
    countActiveWorkOnServer(runtime.getOrchestrationDb(), environmentId) +
    (inFlight.get(environmentId) ?? 0)
  )
}

async function answers(runtime: PlacementRuntime, environmentId: string): Promise<boolean> {
  let timer: NodeJS.Timeout | undefined
  const timeout = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), REACHABLE_TIMEOUT_MS)
  })
  try {
    return await Promise.race([
      runtime
        .callOrchestrationWorkerServer(environmentId, 'status.get', undefined, REACHABLE_TIMEOUT_MS)
        .then(
          () => true,
          () => false
        ),
      timeout
    ])
  } finally {
    clearTimeout(timer)
  }
}

type Decision =
  | { kind: 'existing'; member: WorkerPoolMember }
  | { kind: 'resume'; member: WorkerPoolMember }
  | { kind: 'create'; member: WorkerPoolMember }
  | { kind: 'full'; reason: string }

/** Least-loaded running server with room, oldest use first so equal servers take turns. */
function pickRunning(
  runtime: PlacementRuntime,
  pool: WorkerPool,
  members: readonly WorkerPoolMember[],
  skip: ReadonlySet<string>
): WorkerPoolMember | undefined {
  return members
    .filter((m) => m.state === 'running' && m.environmentId && !skip.has(m.environmentId))
    .map((m) => ({ m, load: workerPoolServerLoad(runtime, m.environmentId!) }))
    .filter(({ load }) => load < pool.maxWorkersPerServer)
    .sort((a, b) => a.load - b.load || a.m.lastBusyAt - b.m.lastBusyAt)[0]?.m
}

function decide(
  runtime: PlacementRuntime,
  userDataPath: string,
  pool: WorkerPool,
  skip: ReadonlySet<string>
): Decision {
  const now = Date.now()
  const members = readWorkerPoolState(userDataPath).members.filter((m) => m.pool === pool.name)
  const running = pickRunning(runtime, pool, members, skip)
  if (running) {
    const member = { ...running, lastBusyAt: now }
    updateWorkerPoolState(userDataPath, (state) => withMember(state, member))
    return { kind: 'existing', member }
  }
  const sleeping = members.find((m) => m.state === 'suspended')
  if (sleeping) {
    const member = { ...sleeping, state: 'resuming' as const, lastBusyAt: now }
    updateWorkerPoolState(userDataPath, (state) => withMember(state, member))
    return { kind: 'resume', member }
  }
  if (members.length < pool.maxServers) {
    const member: WorkerPoolMember = {
      pool: pool.name,
      instanceId: `orca-${pool.name}-${randomUUID().slice(0, 8)}`,
      state: 'creating',
      createdAt: now,
      lastBusyAt: now
    }
    updateWorkerPoolState(userDataPath, (state) => withMember(state, member))
    return { kind: 'create', member }
  }
  const busy = members.filter((m) => m.state === 'running').length
  const changing = members.length - busy
  return {
    kind: 'full',
    reason: `pool ${pool.name} is at its limit: ${members.length} of ${pool.maxServers} servers (${busy} busy with ${pool.maxWorkersPerServer} worker(s) each, ${changing} starting or suspending)`
  }
}

/**
 * Picks a server for one start: a running one with room, else wakes a suspended one, else
 * creates one within `maxServers`, else reports the pool full so the start can be queued.
 */
export async function placeOnWorkerPool(
  runtime: PlacementRuntime,
  userDataPath: string,
  pool: WorkerPool
): Promise<WorkerPoolPlacement> {
  const unreachable = new Set<string>()
  for (;;) {
    const decision = await serializeWorkerPoolOperation(async () =>
      decide(runtime, userDataPath, pool, unreachable)
    )
    if (decision.kind === 'full') {
      return decision
    }
    const { member } = decision
    if (decision.kind === 'existing') {
      const environmentId = member.environmentId!
      const release = hold(environmentId)
      if (await answers(runtime, environmentId)) {
        return { kind: 'server', environmentId, how: 'existing', release }
      }
      release()
      unreachable.add(environmentId)
      continue
    }
    try {
      return decision.kind === 'resume'
        ? await resumeMember(userDataPath, pool, member)
        : await createMember(userDataPath, pool, member)
    } catch (error) {
      if (error instanceof WorkerPoolCapacityError) {
        return { kind: 'full', reason: `pool ${pool.name} has no capacity: ${error.message}` }
      }
      throw error
    }
  }
}

async function resumeMember(
  userDataPath: string,
  pool: WorkerPool,
  member: WorkerPoolMember
): Promise<WorkerPoolPlacement> {
  try {
    const recipeResult = await resumePoolServer({
      userDataPath,
      pool,
      instanceId: member.instanceId,
      environmentId: member.environmentId!,
      recipeResult: member.recipeResult!
    })
    await serializeWorkerPoolOperation(async () =>
      updateWorkerPoolState(userDataPath, (state) =>
        withMember(state, { ...member, state: 'running', recipeResult, lastBusyAt: Date.now() })
      )
    )
    return {
      kind: 'server',
      environmentId: member.environmentId!,
      how: 'resumed',
      release: hold(member.environmentId!)
    }
  } catch (error) {
    await serializeWorkerPoolOperation(async () =>
      updateWorkerPoolState(userDataPath, (state) =>
        withMember(state, { ...member, state: 'suspended' })
      )
    )
    throw error
  }
}

async function createMember(
  userDataPath: string,
  pool: WorkerPool,
  member: WorkerPoolMember
): Promise<WorkerPoolPlacement> {
  try {
    const created = await createPoolServer({ userDataPath, pool, instanceId: member.instanceId })
    await serializeWorkerPoolOperation(async () =>
      updateWorkerPoolState(userDataPath, (state) =>
        withMember(state, { ...member, ...created, state: 'running', lastBusyAt: Date.now() })
      )
    )
    return {
      kind: 'server',
      environmentId: created.environmentId,
      how: 'created',
      release: hold(created.environmentId)
    }
  } catch (error) {
    await serializeWorkerPoolOperation(async () =>
      updateWorkerPoolState(userDataPath, (state) => withoutMember(state, member.instanceId))
    )
    throw error
  }
}
