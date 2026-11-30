import type { OrcaRuntimeService } from '../../orca-runtime'
import type { RpcContext } from '../../rpc/core'
import { OrchestrationError } from '../orchestration-error'
import { remoteForwardKey } from '../federation/remote-owned/remote-forward-caller'
import {
  claimHostPlacement,
  findHostPlacement,
  type HostPlacementPin
} from '../db/hosts/host-placement-store'
import { recordWorkNeeds } from '../db/hosts/host-work-needs-store'
import {
  COORDINATOR_HOST_ID,
  type WorkWeight
} from '../../../../shared/orchestration/hosts/host-registry-contract'
import {
  formatHostSelector,
  HostSelectorError,
  parseHostSelector,
  type HostSelector
} from '../../../../shared/orchestration/hosts/host-selector'
import {
  placeOnHosts,
  type PlacementCandidate
} from '../../../../shared/orchestration/hosts/host-placement'
import {
  explainPlacement,
  type PlacementExplanation
} from '../../../../shared/orchestration/hosts/host-placement-explain'
import type { WorkNeeds } from '../../../../shared/orchestration/hosts/host-resources-contract'
import { placeWithWait } from './host-placement-wait'
import { HOST_RESOURCES_MAX_AGE_MS } from './host-facts'
import { LOGIN_REPORTING_AGENTS } from '../../../../shared/orchestration/hosts/host-agent-fit'
import { listRegisteredHosts } from './host-registry'
import { readLocalLogins } from './host-logins'
import { holdHost, NO_HOLD, serializedPlacement, withInFlight } from './host-placement-holds'
import { checkStartTarget } from './host-start-target'
import { withHostFits, type WorkLocality } from './host-fit-inputs'
import { growForSelector } from './host-pool-placement'
import { startNeeds } from './host-start-needs'

type Values = Record<string, unknown>

/** The params to run the start with, and the hold on its host to drop once the start settled. */
/** note: what placement did to find room (woke or made a pool member), for the caller. */
/** key: the request key its needs were recorded under, to link them to the Dispatch it becomes. */
export type PlacedStart = {
  values: Values
  release: () => void
  note?: string
  explanation?: PlacementExplanation
  key?: string
}

function parseOn(on: string): HostSelector {
  try {
    return parseHostSelector(on)
  } catch (error) {
    if (error instanceof HostSelectorError) {
      throw new OrchestrationError('invalid_argument', `--on ${on}: ${error.message}`, {
        effectsApplied: false
      })
    }
    throw error
  }
}

/** The start's params for a host: placement inputs gone, `on` gone for this coordinator, else the server's ID. */
function paramsFor(values: Values, environmentId: string): Values {
  const {
    on: _on,
    weight: _weight,
    queueMs: _queueMs,
    profile: _profile,
    ramMib: _ramMib,
    diskMib: _diskMib,
    prefer: _prefer,
    ...rest
  } = values
  return environmentId === COORDINATOR_HOST_ID ? rest : { ...rest, on: environmentId }
}

/** The preferred host first (a spread plan's pick, still re-checked here), then the rest in order. */
function preferFirst(ordered: PlacementCandidate[], prefer: string | undefined) {
  const preferred = prefer ? ordered.find((h) => h.environmentId === prefer) : undefined
  return preferred ? [preferred, ...ordered.filter((h) => h !== preferred)] : ordered
}

async function firstAccepted(
  ordered: readonly PlacementCandidate[],
  accepts: ((environmentId: string) => Promise<boolean>) | undefined
): Promise<PlacementCandidate | undefined> {
  for (const host of ordered) {
    if (!accepts || (await accepts(host.environmentId))) {
      return host
    }
  }
  return undefined
}

/** The hosts re-read inside the serialized step (stale reports asked again), keeping the logins
 *  asked for before it. */
async function refreshedInStep(
  runtime: OrcaRuntimeService,
  before: readonly PlacementCandidate[]
): Promise<PlacementCandidate[]> {
  const logins = new Map(before.map((h) => [h.environmentId, h.logins]))
  const now = await listRegisteredHosts(runtime, {
    refresh: 'stale',
    maxAgeMs: HOST_RESOURCES_MAX_AGE_MS
  })
  return now.map((h) => ({ ...h, logins: logins.get(h.environmentId) ?? h.logins }))
}

export type SelectorPlacement = {
  selector: HostSelector
  weight: WorkWeight
  needs: WorkNeeds
  locality: WorkLocality
  agent: string | null
  /** The request's key: a retry finds its host, and the needs are recorded under it. */
  key: string | undefined
  /** Whether the work can run on this host at all (e.g. its worktree is there); all hosts when absent. */
  accepts?: (environmentId: string) => Promise<boolean>
  /** How long a start may wait for room in a full pool; 0 refuses at once. */
  waitMs?: number
  /** A host a spread plan picked; taken when it still fits, else the next best. */
  prefer?: string
}

export type SelectorPlaced = {
  pin: HostPlacementPin
  release: () => void
  note?: string
  explanation: PlacementExplanation
}

/**
 * One serialized step decides each start: fresh facts, the needs of every start in flight and
 * running there, then filter and score (arch §8.9). The host taken holds the start's needs until
 * it settled, and its needs and reasons are recorded under the request key.
 */
export async function placeBySelector(
  runtime: OrcaRuntimeService,
  placement: SelectorPlacement
): Promise<SelectorPlaced> {
  const { selector, weight, needs, agent, key, accepts } = placement
  const needsLogins = !!agent && LOGIN_REPORTING_AGENTS.includes(agent)
  const db = runtime.getOrchestrationDb()
  const on = formatHostSelector(selector)
  const attempt = async () => {
    const [hosts, coordinatorLogins] = await Promise.all([
      listRegisteredHosts(runtime, {
        refresh: 'stale',
        logins: needsLogins,
        maxAgeMs: HOST_RESOURCES_MAX_AGE_MS
      }),
      needsLogins ? readLocalLogins() : Promise.resolve(null)
    ])
    return serializedPlacement(async () => {
      // Waiting for the step may have aged the reports: ask again any host whose report is old.
      const fresh = await refreshedInStep(runtime, hosts)
      const request = {
        selector,
        weight,
        needs,
        agent,
        coordinatorLogins,
        reportsNotBefore: Date.now() - HOST_RESOURCES_MAX_AGE_MS
      }
      const verdict = placeOnHosts(
        withInFlight(withHostFits(db, fresh, placement.locality)),
        request
      )
      const chosen = verdict.ok
        ? await firstAccepted(preferFirst(verdict.ordered, placement.prefer), accepts)
        : undefined
      const grown = chosen
        ? undefined
        : await growForSelector(
            runtime,
            selector,
            weight,
            verdict.ok ? null : verdict.reason,
            request,
            placement.locality,
            accepts
          )
      const environmentId = chosen?.environmentId ?? grown!.environmentId
      const pin: HostPlacementPin = {
        environmentId,
        peerFingerprint:
          environmentId === COORDINATOR_HOST_ID
            ? null
            : (await runtime.resolveOrchestrationWorkerServer(environmentId)).peerFingerprint
      }
      const placed = key ? claimHostPlacement(db, key, pin) : pin
      const explanation = {
        ...explainPlacement(on, needs, verdict, chosen?.environmentId ?? null),
        ...(grown ? { note: grown.note } : {})
      }
      if (key) {
        recordWorkNeeds(
          db,
          key,
          { environmentId: placed.environmentId, weight, needs },
          explanation
        )
      }
      const release = holdHost(placed.environmentId, { key, needs })
      return { pin: placed, release, note: grown?.note, explanation }
    })
  }
  return placeWithWait(key, placement.waitMs ?? 0, attempt)
}

/** The caller's workspace a new-child start grows from (its project's other workers rank first). */
function newChildWorkspace(values: Values, ctx: RpcContext): string | null {
  const caller = ctx.orchestrationCaller
  return values.worktree === 'new-child' && caller && caller.kind !== 'peer'
    ? caller.workspaceId
    : null
}

/**
 * Turns a start's `--on` into the host it runs on: `local` runs it here, a name stays that server,
 * and a selector picks the best live host for the work's weight, needs and agent. A retry of the
 * same request goes to the host (and pairing) its first try was placed on, so a start is never
 * sent to two hosts. Every target is checked before anything is sent: a host that left is refused.
 */
export async function placeWorkerStart(
  runtime: OrcaRuntimeService,
  values: Values,
  ctx: RpcContext,
  requestId: string | undefined
): Promise<PlacedStart> {
  const on = typeof values.on === 'string' ? values.on : undefined
  if (on === undefined) {
    return { values, release: NO_HOLD }
  }
  const { weight, needs } = startNeeds(values)
  const agent = typeof values.agent === 'string' ? values.agent : null
  const selector = parseOn(on)
  if (selector.kind === 'host') {
    if (selector.name === COORDINATOR_HOST_ID) {
      return { values: paramsFor(values, COORDINATOR_HOST_ID), release: NO_HOLD }
    }
    const server = await checkStartTarget(runtime, selector.name, { agent })
    return { values: paramsFor(values, server.environmentId), release: NO_HOLD }
  }
  const from = typeof values.from === 'string' ? values.from : undefined
  const key = remoteForwardKey(runtime, ctx, from, requestId)?.key
  const earlier = key ? findHostPlacement(runtime.getOrchestrationDb(), key) : null
  const placed = earlier
    ? { pin: earlier, release: NO_HOLD, note: undefined, explanation: undefined }
    : await placeBySelector(runtime, {
        selector,
        weight,
        needs,
        locality: {
          hostRepo: typeof values.repo === 'string' ? values.repo : null,
          callerWorktree: newChildWorkspace(values, ctx)
        },
        agent,
        key,
        waitMs: typeof values.queueMs === 'number' ? values.queueMs : 0,
        prefer: typeof values.prefer === 'string' ? values.prefer : undefined
      })
  try {
    if (placed.pin.environmentId !== COORDINATOR_HOST_ID) {
      await checkStartTarget(runtime, placed.pin.environmentId, { pin: placed.pin })
    }
    return {
      values: paramsFor(values, placed.pin.environmentId),
      release: placed.release,
      note: placed.note,
      explanation: placed.explanation,
      key
    }
  } catch (error) {
    placed.release()
    throw error
  }
}
