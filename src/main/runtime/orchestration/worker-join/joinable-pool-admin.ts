import type { OrcaRuntimeService } from '../../orca-runtime'
import type { RpcContext } from '../../rpc/core'
import { OrchestrationError } from '../orchestration-error'
import { refuseWhenWorkerFleetOff } from '../federation/worker-fleet-switch'
import { getHostPool } from '../db/hosts/host-pool-store'
import {
  createJoinablePool,
  deleteJoinablePool,
  getJoinablePool,
  listJoinablePools
} from '../db/hosts/joinable-pool-store'
import type {
  JoinablePool,
  JoinablePoolBundle,
  JoinablePoolDetails,
  JoinablePoolInput,
  JoinablePoolListResult
} from '../../../../shared/orchestration/worker-join/worker-join-contract'
import { WORKER_JOIN_ERROR_CODES } from '../../../../shared/orchestration/worker-join/worker-join-methods'
import { mintJoinLink, revokePoolLinks } from './join-link-store'
import { resolveCoordinatorJoinEndpoint } from './coordinator-join-endpoint'
import { countActiveMembers } from './joined-worker-store'
import { retirePoolMembers } from './joined-worker-removal'
import { buildPoolBundle, resolvePoolChartDir } from './pool-chart-bundle'

type OwnerContext = Pick<RpcContext, 'orchestrationCaller' | 'clientKind'>

const NO_EFFECTS = { effectsApplied: false }

/** Pools admit machines and their chart carries a join link: the owner's act, never an agent's. */
function refuseNonOwner(ctx: OwnerContext): void {
  if (ctx.orchestrationCaller) {
    throw new OrchestrationError(
      'forbidden',
      'Joinable pools are managed by you outside an agent session. No effects were applied.',
      NO_EFFECTS
    )
  }
}

function poolOrThrow(runtime: OrcaRuntimeService, name: string): JoinablePool {
  const pool = getJoinablePool(runtime.parts.orchestration.getOrchestrationDb(), name)
  if (!pool) {
    throw new OrchestrationError(
      WORKER_JOIN_ERROR_CODES.poolUnknown,
      `No joinable pool named ${name}. No effects were applied.`,
      NO_EFFECTS
    )
  }
  return pool
}

export async function createJoinablePoolAsOwner(
  runtime: OrcaRuntimeService,
  input: JoinablePoolInput,
  ctx: OwnerContext
): Promise<JoinablePoolDetails> {
  refuseWhenWorkerFleetOff(runtime, 'Joinable pools')
  refuseNonOwner(ctx)
  const db = runtime.parts.orchestration.getOrchestrationDb()
  if (getHostPool(db, input.name)) {
    throw new OrchestrationError(
      'invalid_argument',
      `${input.name} is already an elastic pool; give the joinable pool another name. No effects were applied.`,
      NO_EFFECTS
    )
  }
  // Refuses before storing anything when the coordinator has only a public address.
  const coordinator = await resolveCoordinatorJoinEndpoint(runtime)
  const pool = createJoinablePool(db, input)
  return { pool, coordinator, members: countActiveMembers(db, pool.name) }
}

export async function listJoinablePoolDetails(
  runtime: OrcaRuntimeService
): Promise<JoinablePoolListResult> {
  refuseWhenWorkerFleetOff(runtime, 'Joinable pools')
  const db = runtime.parts.orchestration.getOrchestrationDb()
  const pools = listJoinablePools(db)
  if (pools.length === 0) {
    return { pools: [] }
  }
  const coordinator = await resolveCoordinatorJoinEndpoint(runtime)
  return {
    pools: pools.map((pool) => ({
      pool,
      coordinator,
      members: countActiveMembers(db, pool.name)
    }))
  }
}

export type JoinablePoolDeleteResult = {
  deleted: boolean
  revokedLinks: number
  retiredMembers: number
}

/** Stops new joins first, then drains and retires the members, then forgets the pool. */
export async function deleteJoinablePoolAsOwner(
  runtime: OrcaRuntimeService,
  name: string,
  ctx: OwnerContext
): Promise<JoinablePoolDeleteResult> {
  refuseWhenWorkerFleetOff(runtime, 'Joinable pools')
  refuseNonOwner(ctx)
  poolOrThrow(runtime, name)
  const db = runtime.parts.orchestration.getOrchestrationDb()
  const revokedLinks = revokePoolLinks(db, name)
  const retiredMembers = await retirePoolMembers(runtime, name)
  return { deleted: deleteJoinablePool(db, name), revokedLinks, retiredMembers }
}

/** The chart, values and a join Secret with a freshly minted pool link, as one archive. */
export async function joinablePoolBundleAsOwner(
  runtime: OrcaRuntimeService,
  name: string,
  ctx: OwnerContext
): Promise<JoinablePoolBundle> {
  refuseWhenWorkerFleetOff(runtime, 'Joinable pools')
  refuseNonOwner(ctx)
  if (ctx.clientKind === 'mobile') {
    throw new OrchestrationError(
      'forbidden',
      'The pool chart downloads on a computer; on the phone, copy the pool details instead. No effects were applied.',
      NO_EFFECTS
    )
  }
  const pool = poolOrThrow(runtime, name)
  const chartDir = await resolvePoolChartDir()
  if (!chartDir) {
    throw new OrchestrationError(
      'unsupported',
      'This Orca install has no worker pool chart. No effects were applied.',
      NO_EFFECTS
    )
  }
  const coordinator = await resolveCoordinatorJoinEndpoint(runtime)
  const db = runtime.parts.orchestration.getOrchestrationDb()
  // One live link per pool: a new download revokes the earlier ones; joined members keep their seats.
  revokePoolLinks(db, pool.name)
  const minted = mintJoinLink(db, { kind: 'pool', pool: pool.name, trust: pool.trust }, coordinator)
  return buildPoolBundle({ pool, coordinator, link: minted.link, chartDir })
}
