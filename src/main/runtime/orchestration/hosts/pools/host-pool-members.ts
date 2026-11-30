import { randomUUID } from 'node:crypto'
import type { OrcaRuntimeService } from '../../../orca-runtime'
import {
  deletePoolMember,
  getPoolMember,
  insertPoolMember,
  listPoolMembers,
  moveMember,
  type StoredPoolMember
} from '../../db/hosts/host-pool-store'
import { writeHostSettings } from '../../db/hosts/host-registry-store'
import type { HostPool } from '../../../../../shared/orchestration/hosts/host-pool-contract'
import {
  hostPoolRecipes,
  PoolCapacityError,
  type HostPoolRecipePort
} from './host-pool-recipe-port'
import { ensureHostLeases } from '../host-liveness-hooks'

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function recipes(): HostPoolRecipePort {
  const port = hostPoolRecipes()
  if (!port) {
    throw new Error(
      'This Orca cannot run pool recipes (no desktop or headless host installed them).'
    )
  }
  return port
}

/** A new member joins the registry as the pool says: its labels plus pool=<name>, no trust. */
async function registerMember(runtime: OrcaRuntimeService, pool: HostPool, environmentId: string) {
  const server = await runtime.resolveOrchestrationWorkerServer(environmentId)
  writeHostSettings(
    runtime.getOrchestrationDb(),
    environmentId,
    {
      hostClass: 'ephemeral',
      accepts: pool.accepts,
      trust: 'none',
      labels: { ...pool.labels, pool: pool.name },
      maxWorkers: pool.memberMaxWorkers
    },
    server.peerFingerprint
  )
}

/** Runs create for a member row in `creating` (again after a restart: create is keyed by the
 *  instance ID, so the recipe returns the same server). */
export async function finishCreate(
  runtime: OrcaRuntimeService,
  pool: HostPool,
  member: StoredPoolMember
): Promise<string> {
  const db = runtime.getOrchestrationDb()
  try {
    const made = await recipes().create(pool, member.instanceId)
    await registerMember(runtime, pool, made.environmentId)
    moveMember(db, member.instanceId, ['creating'], 'ready', made)
    ensureHostLeases(runtime)
    return made.environmentId
  } catch (error) {
    if (error instanceof PoolCapacityError || recipes().isCapacityError(error)) {
      // Nothing was made: the place stays free for the next try.
      deletePoolMember(db, member.instanceId)
    } else {
      moveMember(db, member.instanceId, ['creating'], 'failed', { error: errorText(error) })
    }
    throw error
  }
}

export async function createMember(runtime: OrcaRuntimeService, pool: HostPool): Promise<string> {
  const db = runtime.getOrchestrationDb()
  const instanceId = `${pool.name}-${randomUUID().replaceAll('-', '').slice(0, 8)}`
  insertPoolMember(db, pool.name, instanceId)
  return finishCreate(runtime, pool, getPoolMember(db, instanceId)!)
}

/** Resumes a suspended member; null when another step took it first. */
export async function resumeMember(
  runtime: OrcaRuntimeService,
  pool: HostPool,
  member: StoredPoolMember,
  alreadyResuming = false
): Promise<string | null> {
  const db = runtime.getOrchestrationDb()
  if (!member.environmentId) {
    return null
  }
  if (!alreadyResuming && !moveMember(db, member.instanceId, ['suspended'], 'resuming')) {
    return null
  }
  try {
    const recipeResult = await recipes().resume(
      pool,
      member.instanceId,
      member.environmentId,
      member.recipeResult
    )
    moveMember(db, member.instanceId, ['resuming'], 'ready', { recipeResult })
    ensureHostLeases(runtime)
    return member.environmentId
  } catch (error) {
    const capacity = recipes().isCapacityError(error)
    moveMember(db, member.instanceId, ['resuming'], capacity ? 'suspended' : 'failed', {
      error: errorText(error)
    })
    throw error
  }
}

export async function suspendMember(
  runtime: OrcaRuntimeService,
  pool: HostPool,
  member: StoredPoolMember,
  alreadySuspending = false
): Promise<void> {
  const db = runtime.getOrchestrationDb()
  if (!alreadySuspending && !moveMember(db, member.instanceId, ['ready'], 'suspending')) {
    return
  }
  try {
    await recipes().suspend(pool, member.instanceId, member.recipeResult)
    moveMember(db, member.instanceId, ['suspending'], 'suspended')
  } catch (error) {
    // Still running: it stays a member with room, and the next idle pass tries again.
    moveMember(db, member.instanceId, ['suspending'], 'ready', { error: errorText(error) })
  }
}

export async function destroyMember(
  runtime: OrcaRuntimeService,
  pool: HostPool,
  member: StoredPoolMember
): Promise<void> {
  const db = runtime.getOrchestrationDb()
  moveMember(db, member.instanceId, [member.state], 'destroying')
  try {
    await recipes().destroy(pool, member.instanceId, member.environmentId, member.recipeResult)
    deletePoolMember(db, member.instanceId)
  } catch (error) {
    moveMember(db, member.instanceId, ['destroying'], 'failed', { error: errorText(error) })
    throw error
  }
}

/** Members a pool counts against its maximum: every one that is not failed. */
export function activeMembers(runtime: OrcaRuntimeService, pool: HostPool): StoredPoolMember[] {
  return listPoolMembers(runtime.getOrchestrationDb(), pool.name).filter(
    (member) => member.state !== 'failed'
  )
}
