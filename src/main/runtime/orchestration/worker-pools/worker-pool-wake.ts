import { readWorkerPools, type WorkerPool } from './worker-pool-config'
import { resumePoolServer, suspendPoolServer } from './worker-pool-recipe'
import {
  readWorkerPoolState,
  serializeWorkerPoolOperation,
  updateWorkerPoolState,
  withMember,
  type WorkerPoolMember
} from './worker-pool-state'

/** Pool servers that are asleep on purpose: silence from them is not a lost worker. */
export function sleepingWorkerPoolEnvironmentIds(userDataPath: string): ReadonlySet<string> {
  try {
    return new Set(
      readWorkerPoolState(userDataPath)
        .members.filter((m) => m.state !== 'running' && m.state !== 'creating' && m.environmentId)
        .map((m) => m.environmentId!)
    )
  } catch {
    return new Set()
  }
}

function poolOf(userDataPath: string, member: WorkerPoolMember): WorkerPool | undefined {
  const read = readWorkerPools(userDataPath)
  return read.ok ? read.pools.find((pool) => pool.name === member.pool) : undefined
}

const waking = new Map<string, Promise<void>>()
const SETTLE_POLL_MS = 1_000
const SETTLE_LIMIT_MS = 180_000

/** The suspended member to resume, marked resuming; waits out a suspend or resume already running. */
async function claimSuspendedMember(
  userDataPath: string,
  environmentId: string
): Promise<WorkerPoolMember | undefined> {
  const deadline = Date.now() + SETTLE_LIMIT_MS
  for (;;) {
    const claim = await serializeWorkerPoolOperation(async () => {
      const found = readWorkerPoolState(userDataPath).members.find(
        (m) => m.environmentId === environmentId
      )
      if (!found || found.state === 'running' || found.state === 'creating') {
        return { done: true as const }
      }
      if (found.state !== 'suspended') {
        return { done: false as const }
      }
      const next = { ...found, state: 'resuming' as const, lastBusyAt: Date.now() }
      updateWorkerPoolState(userDataPath, (state) => withMember(state, next))
      return { done: true as const, member: next }
    })
    if (claim.done) {
      return claim.member
    }
    if (Date.now() > deadline) {
      throw new Error('A pool server stayed between suspend and resume for too long.')
    }
    await new Promise((resolve) => setTimeout(resolve, SETTLE_POLL_MS))
  }
}

/**
 * Before mail or a command reaches a pool server: a suspended one is resumed first, once, however
 * many callers arrive meanwhile. Servers outside any pool pass straight through.
 */
export async function wakeWorkerPoolServer(
  userDataPath: string,
  environmentId: string
): Promise<void> {
  const pending = waking.get(environmentId)
  if (pending) {
    return pending
  }
  const run = (async () => {
    const member = await claimSuspendedMember(userDataPath, environmentId)
    if (!member) {
      return
    }
    const pool = poolOf(userDataPath, member)
    if (!pool) {
      throw new Error(`Pool ${member.pool} is no longer declared, so its server cannot be woken.`)
    }
    let state: WorkerPoolMember['state'] = 'suspended'
    let recipeResult = member.recipeResult
    try {
      recipeResult = await resumePoolServer({
        userDataPath,
        pool,
        instanceId: member.instanceId,
        environmentId,
        recipeResult: member.recipeResult!
      })
      state = 'running'
    } finally {
      await serializeWorkerPoolOperation(async () =>
        updateWorkerPoolState(userDataPath, (s) =>
          withMember(s, { ...member, state, recipeResult, lastBusyAt: Date.now() })
        )
      )
    }
  })()
  waking.set(environmentId, run)
  try {
    await run
  } finally {
    waking.delete(environmentId)
  }
}

/** Suspends one idle member; a failed suspend leaves it running and is retried next sweep. */
export async function suspendIdleWorkerPoolMember(
  userDataPath: string,
  pool: WorkerPool,
  member: WorkerPoolMember
): Promise<void> {
  const claimed = await serializeWorkerPoolOperation(async () => {
    const now = readWorkerPoolState(userDataPath).members.find(
      (m) => m.instanceId === member.instanceId
    )
    if (!now || now.state !== 'running' || now.lastBusyAt !== member.lastBusyAt) {
      return false
    }
    updateWorkerPoolState(userDataPath, (s) => withMember(s, { ...now, state: 'suspending' }))
    return true
  })
  if (!claimed) {
    return
  }
  let state: WorkerPoolMember['state'] = 'running'
  try {
    await suspendPoolServer({
      pool,
      instanceId: member.instanceId,
      recipeResult: member.recipeResult!
    })
    state = 'suspended'
  } finally {
    await serializeWorkerPoolOperation(async () =>
      updateWorkerPoolState(userDataPath, (s) =>
        withMember(s, {
          ...member,
          state,
          lastBusyAt: state === 'running' ? Date.now() : member.lastBusyAt
        })
      )
    )
  }
}
