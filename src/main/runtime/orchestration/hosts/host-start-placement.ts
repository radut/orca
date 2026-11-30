import type { OrcaRuntimeService } from '../../orca-runtime'
import type { RpcContext } from '../../rpc/core'
import { OrchestrationError } from '../orchestration-error'
import { remoteForwardKey } from '../federation/remote-owned/remote-forward-caller'
import {
  claimHostPlacement,
  findHostPlacement,
  type HostPlacementPin
} from '../db/hosts/host-placement-store'
import {
  COORDINATOR_HOST_ID,
  type WorkWeight
} from '../../../../shared/orchestration/hosts/host-registry-contract'
import {
  HostSelectorError,
  parseHostSelector,
  type HostSelector
} from '../../../../shared/orchestration/hosts/host-selector'
import {
  placeOnHosts,
  type PlacementCandidate,
  type PlacementRequest
} from '../../../../shared/orchestration/hosts/host-placement'
import { growPool, selectorPool } from './pools/host-pool-growth'
import { placeWithWait } from './host-placement-wait'
import { hostFactsAreFresh } from './host-facts'
import { LOGIN_REPORTING_AGENTS } from '../../../../shared/orchestration/hosts/host-agent-fit'
import { listRegisteredHosts } from './host-registry'
import { readLocalLogins } from './host-logins'
import { holdHost, NO_HOLD, serializedPlacement, withInFlight } from './host-placement-holds'
import { checkStartTarget } from './host-start-target'

type Values = Record<string, unknown>

/** The params to run the start with, and the hold on its host to drop once the start settled. */
/** note: what placement did to find room (woke or made a pool member), for the caller. */
export type PlacedStart = { values: Values; release: () => void; note?: string }

/** waitPool: the pool was full, so a start allowed to wait may get room later. */
function placementRefused(message: string, waitPool?: string): OrchestrationError {
  return new OrchestrationError('placement_refused', `${message} No effects were applied.`, {
    effectsApplied: false,
    ...(waitPool ? { waitPool } : {})
  })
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

/** The start's params for a host: `on` gone for this coordinator, else the server's ID. */
function paramsFor(values: Values, environmentId: string): Values {
  const { on: _on, weight: _weight, queueMs: _queueMs, ...rest } = values
  return environmentId === COORDINATOR_HOST_ID ? rest : { ...rest, on: environmentId }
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

/**
 * When no live host fits a `pool=<name>` selector, the pool makes room (wakes or creates a
 * member); any other selector, or a pool that cannot, refuses with every reason.
 */
async function growForSelector(
  runtime: OrcaRuntimeService,
  selector: HostSelector,
  weight: WorkWeight,
  refusal: string | null,
  fits: (environmentId: string) => Promise<string | null>
): Promise<{ environmentId: string; note: string }> {
  const why = refusal ?? 'No matching host has what this work needs.'
  const pool = selectorPool(runtime, selector)
  if (!pool) {
    throw placementRefused(why)
  }
  if (!pool.accepts.includes(weight)) {
    throw placementRefused(`${why} Pool ${pool.name} does not take ${weight} work.`)
  }
  const grown = await growPool(runtime, pool)
  if (!grown.ok) {
    throw placementRefused(`${why} ${grown.reason}`, grown.full ? pool.name : undefined)
  }
  const misfit = await fits(grown.environmentId)
  if (misfit) {
    throw placementRefused(`${why} The pool's new member does not fit either: ${misfit}`)
  }
  return { environmentId: grown.environmentId, note: grown.note }
}

/**
 * A member the pool just woke or made goes through the same checks as any host (the whole
 * selector, weight, agent fit and the work's own predicate), asked about itself now; why not, or
 * null when it fits. Its lease may not exist yet, so only an answered probe counts as live.
 */
async function grownHostFits(
  runtime: OrcaRuntimeService,
  environmentId: string,
  request: PlacementRequest,
  accepts: ((environmentId: string) => Promise<boolean>) | undefined
): Promise<string | null> {
  const needsLogins = !!request.agent && LOGIN_REPORTING_AGENTS.includes(request.agent)
  const hosts = await listRegisteredHosts(runtime, {
    refresh: 'always',
    logins: needsLogins,
    only: environmentId
  })
  const host = hosts.find((h) => h.environmentId === environmentId)
  if (!host) {
    return 'it is not paired here'
  }
  // Asked just now (its probe would have failed otherwise): a lease not yet back from the pool's own
  // "away" is not a refusal; any other lease state is.
  const answered = host.probeError === null && hostFactsAreFresh(host.facts, Date.now())
  const leaseState =
    answered && (host.leaseState === null || host.leaseState === 'away') ? 'live' : host.leaseState
  if (!answered) {
    return 'it did not answer after it was started'
  }
  const verdict = placeOnHosts([{ ...host, leaseState }], request)
  if (!verdict.ok) {
    return verdict.reason
  }
  return !accepts || (await accepts(environmentId)) ? null : 'it lacks what this work needs'
}

export async function placeBySelector(
  runtime: OrcaRuntimeService,
  selector: HostSelector,
  weight: WorkWeight,
  agent: string | null,
  key: string | undefined,
  /** Whether the work can run on this host at all (e.g. its worktree is there); all hosts when absent. */
  accepts?: (environmentId: string) => Promise<boolean>,
  /** How long a start may wait for room in a full pool; 0 refuses at once. */
  waitMs = 0
): Promise<{ pin: HostPlacementPin; release: () => void; note?: string }> {
  const needsLogins = !!agent && LOGIN_REPORTING_AGENTS.includes(agent)
  const attempt = async () => {
    const [hosts, coordinatorLogins] = await Promise.all([
      listRegisteredHosts(runtime, { refresh: 'stale', logins: needsLogins }),
      needsLogins ? readLocalLogins() : Promise.resolve(null)
    ])
    return serializedPlacement(async () => {
      const verdict = placeOnHosts(withInFlight(hosts), {
        selector,
        weight,
        agent,
        coordinatorLogins
      })
      const chosen = verdict.ok ? await firstAccepted(verdict.ordered, accepts) : undefined
      const grown = chosen
        ? undefined
        : await growForSelector(
            runtime,
            selector,
            weight,
            verdict.ok ? null : verdict.reason,
            (env) =>
              grownHostFits(runtime, env, { selector, weight, agent, coordinatorLogins }, accepts)
          )
      const environmentId = chosen?.environmentId ?? grown!.environmentId
      const pin: HostPlacementPin = {
        environmentId,
        peerFingerprint:
          environmentId === COORDINATOR_HOST_ID
            ? null
            : (await runtime.resolveOrchestrationWorkerServer(environmentId)).peerFingerprint
      }
      const placed = key ? claimHostPlacement(runtime.getOrchestrationDb(), key, pin) : pin
      return { pin: placed, release: holdHost(placed.environmentId), note: grown?.note }
    })
  }
  return placeWithWait(key, waitMs, attempt)
}

/**
 * Turns a start's `--on` into the host it runs on: `local` runs it here, a name stays that server,
 * and a selector picks the best live host for the work's weight and agent. A retry of the same
 * request goes to the host (and pairing) its first try was placed on, so a start is never sent to
 * two hosts. Every target is checked before anything is sent: a host that left is refused.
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
  const weight: WorkWeight = values.weight === 'light' ? 'light' : 'heavy'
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
  const queueMs = typeof values.queueMs === 'number' ? values.queueMs : 0
  const { pin, release, note } = earlier
    ? { pin: earlier, release: NO_HOLD, note: undefined }
    : await placeBySelector(runtime, selector, weight, agent, key, undefined, queueMs)
  try {
    if (pin.environmentId !== COORDINATOR_HOST_ID) {
      await checkStartTarget(runtime, pin.environmentId, { pin })
    }
    return { values: paramsFor(values, pin.environmentId), release, note }
  } catch (error) {
    release()
    throw error
  }
}
