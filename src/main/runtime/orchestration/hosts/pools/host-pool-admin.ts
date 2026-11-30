import type { OrcaRuntimeService } from '../../../orca-runtime'
import type { RpcContext } from '../../../rpc/core'
import { OrchestrationError } from '../../orchestration-error'
import {
  deleteHostPool,
  getHostPool,
  listHostPools,
  listPoolMembers,
  writeHostPool
} from '../../db/hosts/host-pool-store'
import type {
  HostPool,
  HostPoolListResult
} from '../../../../../shared/orchestration/hosts/host-pool-contract'
import type {
  PoolRemoveParams,
  PoolSetParams
} from '../../../../../shared/rpc-contract/orchestration/orchestration-host-pool-params'
import { destroyMember } from './host-pool-members'
import { armPoolSweep } from './host-pool-sweep'

type SetParams = ReturnType<typeof PoolSetParams.parse>
type RemoveParams = ReturnType<typeof PoolRemoveParams.parse>

function refusePeer(ctx: Pick<RpcContext, 'orchestrationCaller'>): void {
  if (ctx.orchestrationCaller?.kind === 'peer') {
    throw new OrchestrationError('forbidden', 'A paired Orca cannot change this Orca’s pools.')
  }
}

/** Declares a pool or changes the fields given. Members keep running; new limits apply from now. */
export function setHostPool(
  runtime: OrcaRuntimeService,
  params: SetParams,
  ctx: Pick<RpcContext, 'orchestrationCaller'>
): HostPool {
  refusePeer(ctx)
  const db = runtime.getOrchestrationDb()
  const current = getHostPool(db, params.pool)
  const repoPath = params.repoPath ?? current?.repoPath
  const recipeId = params.recipeId ?? current?.recipeId
  if (!repoPath || !recipeId) {
    throw new OrchestrationError(
      'invalid_argument',
      `A new pool needs --repo (the checkout whose orca.yaml declares the recipe) and --recipe.`
    )
  }
  const pool: HostPool = {
    name: params.pool,
    repoPath,
    recipeId,
    maxMembers: params.maxMembers ?? current?.maxMembers ?? 2,
    memberMaxWorkers: params.memberMaxWorkers ?? current?.memberMaxWorkers ?? 1,
    idleSuspendSeconds: params.idleSuspendSeconds ?? current?.idleSuspendSeconds ?? 900,
    accepts: params.accepts ?? current?.accepts ?? ['light', 'heavy'],
    labels: params.labels ?? current?.labels ?? {}
  }
  writeHostPool(db, pool)
  armPoolSweep(runtime)
  return pool
}

export function listHostPoolStatus(runtime: OrcaRuntimeService, name?: string): HostPoolListResult {
  const db = runtime.getOrchestrationDb()
  return {
    pools: listHostPools(db)
      .filter((pool) => !name || pool.name === name)
      .map((pool) => ({
        pool,
        members: listPoolMembers(db, pool.name).map(
          ({ recipeResult: _result, ...member }) => member
        )
      }))
  }
}

/** Removes a pool; its members are destroyed first when asked, else it must have none left. */
export async function removeHostPool(
  runtime: OrcaRuntimeService,
  params: RemoveParams,
  ctx: Pick<RpcContext, 'orchestrationCaller'>
): Promise<{ removed: string; destroyed: number }> {
  refusePeer(ctx)
  const db = runtime.getOrchestrationDb()
  const pool = getHostPool(db, params.pool)
  if (!pool) {
    throw new OrchestrationError('not_found', `No pool ${params.pool}.`)
  }
  const members = listPoolMembers(db, pool.name)
  if (members.length > 0 && !params.destroyMembers) {
    throw new OrchestrationError(
      'invalid_argument',
      `Pool ${pool.name} still has ${members.length} member(s); pass --destroy-members to remove them with it.`
    )
  }
  for (const member of members) {
    await destroyMember(runtime, pool, member)
  }
  deleteHostPool(db, pool.name)
  return { removed: pool.name, destroyed: members.length }
}
