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
  JoinablePoolListResult,
  WorkerImage
} from '../../../../shared/orchestration/worker-join/worker-join-contract'
import { WORKER_JOIN_ERROR_CODES } from '../../../../shared/orchestration/worker-join/worker-join-methods'
import { mintJoinLink, revokePoolLinks } from './join-link-store'
import { resolveCoordinatorJoinEndpoint } from './coordinator-join-endpoint'
import { countActiveMembers } from './joined-worker-store'
import { retirePoolMembers } from './joined-worker-removal'
import { buildPoolBundle, resolvePoolChartDir } from './pool-chart-bundle'
import { readWorkerImage, writeWorkerImage } from '../db/hosts/worker-image-store'
import { WORKER_IMAGE_DIGEST } from '../../../../shared/orchestration/worker-join/worker-join-params'
import { ownAppVersion } from '../hosts/host-registry'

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
  const image = await workerImageStatus(runtime)
  if (pools.length === 0) {
    return { pools: [], ...image }
  }
  const coordinator = await resolveCoordinatorJoinEndpoint(runtime)
  return {
    pools: pools.map((pool) => ({
      pool,
      coordinator,
      members: countActiveMembers(db, pool.name)
    })),
    ...image
  }
}

export type WorkerImageStatus = { workerImage: WorkerImage | null; coordinatorVersion?: string }

function builtInWorkerImage(): string | null {
  const image = typeof ORCA_DEFAULT_WORKER_IMAGE === 'string' ? ORCA_DEFAULT_WORKER_IMAGE : ''
  return WORKER_IMAGE_DIGEST.test(image) ? image : null
}

/** The coordinator's setting, else the image this release was built with. */
export async function workerImageStatus(runtime: OrcaRuntimeService): Promise<WorkerImageStatus> {
  const coordinatorVersion = (await ownAppVersion(runtime)) ?? undefined
  const set = readWorkerImage(runtime.parts.orchestration.getOrchestrationDb())
  const built = builtInWorkerImage()
  const workerImage: WorkerImage | null = set
    ? { ...set, source: 'setting' }
    : built
      ? { image: built, version: coordinatorVersion ?? null, source: 'build' }
      : null
  return { workerImage, ...(coordinatorVersion ? { coordinatorVersion } : {}) }
}

/** The image pools without their own use; set by the owner (or the delivery that builds it). */
export async function setWorkerImageAsOwner(
  runtime: OrcaRuntimeService,
  params: { image: string | null; version?: string | null },
  ctx: OwnerContext
): Promise<WorkerImageStatus> {
  refuseWhenWorkerFleetOff(runtime, 'Worker images')
  refuseNonOwner(ctx)
  writeWorkerImage(
    runtime.parts.orchestration.getOrchestrationDb(),
    params.image,
    params.version ?? null
  )
  return workerImageStatus(runtime)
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
