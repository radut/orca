import type { PoolRuntime } from './host-pool-recipe-port'
import { getHostPool, listPoolMembers } from '../../db/hosts/host-pool-store'
import type { HostPool } from '../../../../../shared/orchestration/hosts/host-pool-contract'
import type { HostSelector } from '../../../../../shared/orchestration/hosts/host-selector'
import { activeMembers, createMember, resumeInFlight, resumeMember } from './host-pool-members'
import { armPoolSweep } from './host-pool-sweep'

/** The declared pool a selector asks for by `pool=<name>`, if any. */
export function selectorPool(runtime: PoolRuntime, selector: HostSelector): HostPool | null {
  if (selector.kind !== 'match') {
    return null
  }
  const term = selector.conditions.find((condition) => condition.kind === 'pool')
  return term ? getHostPool(runtime.getOrchestrationDb(), term.value) : null
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Makes room in a pool none of whose live members fits: wakes a suspended member, else creates
 * one while the pool is under its maximum. Returns the member's environment ID, or why not.
 */
export async function growPool(
  runtime: PoolRuntime,
  pool: HostPool
): Promise<{ ok: true; environmentId: string } | { ok: false; reason: string }> {
  const members = activeMembers(runtime, pool)
  try {
    for (const member of members.filter((m) => m.state === 'suspended')) {
      const environmentId = await resumeMember(runtime, pool, member)
      if (environmentId) {
        armPoolSweep(runtime)
        return { ok: true, environmentId }
      }
    }
    if (members.length < pool.maxMembers) {
      const environmentId = await createMember(runtime, pool)
      armPoolSweep(runtime)
      return { ok: true, environmentId }
    }
  } catch (error) {
    return { ok: false, reason: errorText(error) }
  }
  return {
    ok: false,
    reason: `Pool ${pool.name} is full: ${members.length}/${pool.maxMembers} members, all busy or changing state.`
  }
}

/**
 * A command or message for a worker on a suspended member wakes the member first; reads never do.
 * A member already waking is waited for by its own resume.
 */
export async function wakePoolMember(runtime: PoolRuntime, environmentId: string): Promise<void> {
  const db = runtime.getOrchestrationDb()
  const member = listPoolMembers(db).find((m) => m.environmentId === environmentId)
  const pool = member ? getHostPool(db, member.pool) : null
  if (!member || !pool) {
    return
  }
  const waking = resumeInFlight(member.instanceId)
  if (waking) {
    await waking
  } else if (member.state === 'suspended') {
    await resumeMember(runtime, pool, member)
    armPoolSweep(runtime)
  }
}
