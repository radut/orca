import type { OrcaRuntimeService } from '../../orca-runtime'
import type { RpcContext } from '../../rpc/core'
import { OrchestrationError } from '../orchestration-error'
import { remoteForwardKey } from '../federation/remote-owned/remote-forward-caller'
import { claimHostPlacement, findHostPlacement } from '../db/hosts/host-registry-store'
import {
  COORDINATOR_HOST_ID,
  type WorkWeight
} from '../../../../shared/orchestration/hosts/host-registry-contract'
import {
  HostSelectorError,
  parseHostSelector,
  type HostSelector
} from '../../../../shared/orchestration/hosts/host-selector'
import { placeOnHosts } from '../../../../shared/orchestration/hosts/host-placement'
import { listRegisteredHosts } from './host-registry'
import { readHostLeaseStates } from './host-lease-states'

type Values = Record<string, unknown>

/** The params to run the start with, and the hold on its host to drop once the start settled. */
export type PlacedStart = { values: Values; release: () => void }

// Starts chosen but not yet recorded as a placement there; counted as load so two concurrent
// selector starts never both take a host's last place.
const inFlight = new Map<string, number>()
let placing: Promise<unknown> = Promise.resolve()

function hold(environmentId: string): () => void {
  inFlight.set(environmentId, (inFlight.get(environmentId) ?? 0) + 1)
  let released = false
  return () => {
    if (released) {
      return
    }
    released = true
    const left = (inFlight.get(environmentId) ?? 1) - 1
    if (left > 0) {
      inFlight.set(environmentId, left)
    } else {
      inFlight.delete(environmentId)
    }
  }
}

/** One placement decides at a time, so each sees the holds of those before it. */
function serialized<T>(step: () => Promise<T>): Promise<T> {
  const next = placing.then(step, step)
  placing = next.catch(() => undefined)
  return next
}

const NO_HOLD = (): void => undefined

function refused(message: string): OrchestrationError {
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

/** A named host runs what it is asked to unless the owner took it out of the fleet. */
async function checkNamedHost(runtime: OrcaRuntimeService, name: string): Promise<void> {
  const server = await runtime.resolveOrchestrationWorkerServer(name)
  if (readHostLeaseStates(runtime).get(server.environmentId) === 'left') {
    throw refused(
      `${server.name} has left the fleet; bring it back with server-back before starting work there.`
    )
  }
}

/** The paired server's name for an environment, or undefined once it is no longer paired. */
async function serverName(
  runtime: OrcaRuntimeService,
  environmentId: string
): Promise<string | undefined> {
  const servers = await runtime.listOrchestrationWorkerServers()
  return servers.find((s) => s.environmentId === environmentId)?.name
}

/**
 * Turns a start's `--on` into the host it runs on: a name stays as it is (unless that host left),
 * `local` runs it here, and a selector picks the best live host. A retry of the same request goes
 * to the host its first try was placed on, so a start is never sent to two hosts.
 * Returns the params to run with: `on` names one server, or is gone for this coordinator.
 */
export async function placeWorkerStart(
  runtime: OrcaRuntimeService,
  values: Values,
  ctx: RpcContext,
  requestId: string | undefined,
  weight: WorkWeight
): Promise<PlacedStart> {
  const on = typeof values.on === 'string' ? values.on : undefined
  if (on === undefined) {
    return { values, release: NO_HOLD }
  }
  const selector = parseOn(on)
  const here = (): Values => {
    const { on: _on, ...rest } = values
    return rest
  }
  if (selector.kind === 'host') {
    if (selector.name === COORDINATOR_HOST_ID) {
      return { values: here(), release: NO_HOLD }
    }
    await checkNamedHost(runtime, selector.name)
    return { values, release: NO_HOLD }
  }
  const from = typeof values.from === 'string' ? values.from : undefined
  const key = remoteForwardKey(runtime, ctx, from, requestId)?.key
  const earlier = key ? findHostPlacement(runtime.getOrchestrationDb(), key) : null
  if (earlier !== null) {
    if (earlier === COORDINATOR_HOST_ID) {
      return { values: here(), release: NO_HOLD }
    }
    const name = await serverName(runtime, earlier)
    if (name === undefined) {
      throw refused(`This request was placed on a server that is no longer paired.`)
    }
    return { values: { ...values, on: name }, release: NO_HOLD }
  }
  return serialized(async () => {
    const hosts = (await listRegisteredHosts(runtime, 'stale')).map((host) => ({
      ...host,
      load: host.load + (inFlight.get(host.environmentId) ?? 0)
    }))
    const verdict = placeOnHosts(hosts, { selector, weight })
    if (!verdict.ok) {
      throw refused(verdict.reason)
    }
    const chosen = verdict.ordered[0]!
    const placed = key
      ? claimHostPlacement(runtime.getOrchestrationDb(), key, chosen.environmentId)
      : chosen.environmentId
    const release = hold(placed)
    if (placed === COORDINATOR_HOST_ID) {
      return { values: here(), release }
    }
    const name = placed === chosen.environmentId ? chosen.name : await serverName(runtime, placed)
    return { values: { ...values, on: name ?? placed }, release }
  })
}
