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
  type PlacementCandidate
} from '../../../../shared/orchestration/hosts/host-placement'
import { growPool, selectorPool } from './pools/host-pool-growth'
import { LOGIN_REPORTING_AGENTS } from '../../../../shared/orchestration/hosts/host-agent-fit'
import { listRegisteredHosts } from './host-registry'
import { readLocalLogins } from './host-logins'
import { holdHost, NO_HOLD, serializedPlacement, withInFlight } from './host-placement-holds'
import { checkStartTarget } from './host-start-target'

type Values = Record<string, unknown>

/** The params to run the start with, and the hold on its host to drop once the start settled. */
export type PlacedStart = { values: Values; release: () => void }

function placementRefused(message: string): OrchestrationError {
  return new OrchestrationError('placement_refused', `${message} No effects were applied.`, {
    effectsApplied: false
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
  const { on: _on, weight: _weight, ...rest } = values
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
  refusal: string | null
): Promise<string> {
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
    throw placementRefused(`${why} ${grown.reason}`)
  }
  return grown.environmentId
}

export async function placeBySelector(
  runtime: OrcaRuntimeService,
  selector: HostSelector,
  weight: WorkWeight,
  agent: string | null,
  key: string | undefined,
  /** Whether the work can run on this host at all (e.g. its worktree is there); all hosts when absent. */
  accepts?: (environmentId: string) => Promise<boolean>
): Promise<{ pin: HostPlacementPin; release: () => void }> {
  const needsLogins = !!agent && LOGIN_REPORTING_AGENTS.includes(agent)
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
    const environmentId =
      chosen?.environmentId ??
      (await growForSelector(runtime, selector, weight, verdict.ok ? null : verdict.reason))
    const pin: HostPlacementPin = {
      environmentId,
      peerFingerprint:
        environmentId === COORDINATOR_HOST_ID
          ? null
          : (await runtime.resolveOrchestrationWorkerServer(environmentId)).peerFingerprint
    }
    const placed = key ? claimHostPlacement(runtime.getOrchestrationDb(), key, pin) : pin
    return { pin: placed, release: holdHost(placed.environmentId) }
  })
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
  const { pin, release } = earlier
    ? { pin: earlier, release: NO_HOLD }
    : await placeBySelector(runtime, selector, weight, agent, key)
  try {
    if (pin.environmentId !== COORDINATOR_HOST_ID) {
      await checkStartTarget(runtime, pin.environmentId, { pin })
    }
    return { values: paramsFor(values, pin.environmentId), release }
  } catch (error) {
    release()
    throw error
  }
}
