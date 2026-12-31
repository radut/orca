import type { OrcaRuntimeService } from '../../orca-runtime'
import { OrchestrationError } from '../orchestration-error'
import type { OrchestrationDb } from '../db/orchestration-db'
import { hostRepoKey } from '../db/hosts/host-repo-store'
import { listJoinablePools } from '../db/hosts/joinable-pool-store'
import {
  heavyRunsByHost,
  readWeightHistory,
  recordWeightRun,
  weightKey
} from '../db/hosts/work-weight-store'
import {
  adviseStart,
  estimateWeight,
  presumedKind,
  WEIGHT_HISTORY_MIN_RUNS,
  type AdviceHost,
  type PlacementAdvice,
  type WeightEstimate
} from '../../../../shared/orchestration/hosts/heavy-work-placement'
import { placeOnHosts } from '../../../../shared/orchestration/hosts/host-placement'
import { ramLeftMib } from '../../../../shared/orchestration/hosts/host-resource-fit'
import { workNeeds } from '../../../../shared/orchestration/hosts/host-resources-contract'
import { COORDINATOR_HOST_ID } from '../../../../shared/orchestration/hosts/host-registry-contract'
import {
  effectiveMaxSize,
  onDemandSettings,
  poolMode,
  POD_OVERHEAD_MIB,
  POOL_MANAGER_LABEL
} from '../../../../shared/orchestration/worker-join/pool-on-demand-settings'
import { HOST_RESOURCES_MAX_AGE_MS } from './host-facts'
import { listRegisteredHosts } from './host-registry'
import { withHostFits, withInFlight } from './host-fit-inputs'

type Values = Record<string, unknown>

function specOf(db: OrchestrationDb, values: Values): string {
  if (typeof values.spec === 'string') {
    return values.spec
  }
  return typeof values.task === 'string' ? (db.tasks.getTask(values.task)?.spec ?? '') : ''
}

function repoOf(values: Values): string | null {
  return typeof values.repo === 'string' && values.repo.trim() ? hostRepoKey(values.repo) : null
}

/** The start's weight: --weight, else its repo's (or any repo's) recent runs of its kind, else the spec. */
export function estimateStart(db: OrchestrationDb, values: Values): WeightEstimate {
  const spec = specOf(db, values)
  const { kind } = presumedKind(spec)
  const own = readWeightHistory(db, weightKey(repoOf(values), kind))
  const history =
    own.length >= WEIGHT_HISTORY_MIN_RUNS ? own : readWeightHistory(db, weightKey(null, kind))
  const explicit =
    values.weight === 'light' || values.weight === 'heavy' ? values.weight : undefined
  return estimateWeight({ spec, explicit, history })
}

function neededRamMib(values: Values, estimate: WeightEstimate): number {
  if (typeof values.ramMib === 'number') {
    return values.ramMib
  }
  const profile = estimate.kind === 'typecheck' ? 'typecheck' : 'heavy'
  return Math.max(workNeeds({ weight: 'heavy', profile }).ramMib, estimate.ramMib ?? 0)
}

/** What the recommendation needs to know, read fresh: hosts with their room and heavy runs, pools. */
async function adviceInputs(
  runtime: OrcaRuntimeService,
  needsRamMib: number
): Promise<{
  hosts: AdviceHost[]
  pools: { name: string; takesHeavy: boolean; maxPodRamMib: number | null }[]
}> {
  const db = runtime.parts.orchestration.getOrchestrationDb()
  const listed = await listRegisteredHosts(runtime, {
    refresh: 'stale',
    maxAgeMs: HOST_RESOURCES_MAX_AGE_MS
  })
  const candidates = withInFlight(
    db,
    withHostFits(db, listed, { hostRepo: null, callerWorktree: null })
  )
  const verdict = placeOnHosts(candidates, {
    selector: { kind: 'any' },
    weight: 'heavy',
    needs: { ...workNeeds({ weight: 'heavy' }), ramMib: needsRamMib },
    reportsNotBefore: Date.now() - HOST_RESOURCES_MAX_AGE_MS
  })
  const runs = heavyRunsByHost(db)
  // Only hosts that take this coordinator's work count: not plain remotes, pool managers or hosts that left.
  const workers = candidates.filter(
    (host) =>
      host.fleetRole !== 'remote' &&
      host.labels[POOL_MANAGER_LABEL] === undefined &&
      host.leaseState !== 'left'
  )
  const hosts = workers.map((host): AdviceHost => {
    const considered = verdict.considered.find((c) => c.environmentId === host.environmentId)
    return {
      environmentId: host.environmentId,
      name: host.name,
      pool: host.labels.pool ?? (host.hostClass === 'ephemeral' ? host.name : null),
      refusal: considered ? considered.refusal : 'is not listed',
      freeRamMib: host.fit ? ramLeftMib(host.fit) : null,
      heavyRuns: runs.get(host.environmentId)?.heavyRuns ?? 0,
      fullChecks: runs.get(host.environmentId)?.fullChecks ?? 0
    }
  })
  const pools = listJoinablePools(db)
    .filter((pool) => poolMode(pool) === 'on-demand')
    .map((pool) => {
      const max = effectiveMaxSize(onDemandSettings(pool))
      return {
        name: pool.name,
        takesHeavy: pool.accepts.includes('heavy'),
        maxPodRamMib: max ? max.memoryMib - POD_OVERHEAD_MIB : null
      }
    })
  return { hosts, pools }
}

export type HeavyAdvised = { estimate: WeightEstimate; advice: PlacementAdvice }

/**
 * A worker-start without --on on a coordinator with a fleet: light work runs here, heavy work is
 * refused here with where to start it (or that the person must choose), so it never lands on the
 * coordinator by default. --on (local included) always runs as named.
 */
export async function adviseUnplacedStart(
  runtime: OrcaRuntimeService,
  values: Values
): Promise<HeavyAdvised> {
  const db = runtime.parts.orchestration.getOrchestrationDb()
  const estimate = estimateStart(db, values)
  const needsRamMib = neededRamMib(values, estimate)
  if (estimate.weight === 'light') {
    return { estimate, advice: { kind: 'as-asked', why: estimate.why } }
  }
  const { hosts, pools } = await adviceInputs(runtime, needsRamMib)
  const advice = adviseStart({ on: undefined, estimate, needsRamMib, hosts, pools })
  if (advice.kind === 'as-asked') {
    return { estimate, advice }
  }
  throw adviceRefusal(estimate, advice)
}

function adviceRefusal(estimate: WeightEstimate, advice: PlacementAdvice): OrchestrationError {
  const recommendation = {
    weight: estimate.weight,
    workKind: estimate.kind,
    source: estimate.source,
    ...advice
  }
  const tail = 'Or run it here anyway with --on local. No effects were applied.'
  if (advice.kind === 'host') {
    return new OrchestrationError(
      'heavy_work_placement',
      `Heavy work is not started on the coordinator: ${advice.why}. Start it with --on ${advice.name} (a new worktree there takes --worktree new-top-level --repo id:<repoId> from that host). ${tail}`,
      { effectsApplied: false, recommendation }
    )
  }
  if (advice.kind === 'grow-pool') {
    return new OrchestrationError(
      'heavy_work_placement',
      `Heavy work is not started on the coordinator: ${advice.why}. Start it with --on pool=${advice.pool} --ram ${Math.ceil(advice.ramMib / 1024)}g; to keep heavy pods that large, set the pool's heavy size in Fleet. ${tail}`,
      { effectsApplied: false, recommendation }
    )
  }
  return new OrchestrationError(
    'placement_needs_decision',
    `Heavy work needs a decision: ${advice.kind === 'needs-decision' ? advice.why : estimate.why}. Ask the person which host to use (--on <host>), whether to wait for room (--on any --queue-ms <ms>), or to run it here (--on local). No effects were applied.`,
    { effectsApplied: false, recommendation }
  )
}

/** The weight history run a start opens once its Dispatch exists on a fleet host. */
export type WeighedStart = { key: string; kind: string; heavy: boolean }

/** Read from the start's own params, before placement strips --weight. */
export function weighStart(db: OrchestrationDb, values: Values): WeighedStart {
  const estimate = estimateStart(db, values)
  return {
    key: weightKey(repoOf(values), estimate.kind),
    kind: estimate.kind,
    heavy: estimate.weight === 'heavy'
  }
}

export function recordPlacedWeight(
  db: OrchestrationDb,
  weighed: WeighedStart,
  environmentId: string,
  dispatchId: string
): void {
  if (environmentId !== COORDINATOR_HOST_ID) {
    recordWeightRun(db, { dispatchId, environmentId, ...weighed })
  }
}
