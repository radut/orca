import {
  COORDINATOR_HOST_ID,
  effectiveMaxWorkers,
  type HostLogin,
  type WorkWeight
} from './host-registry-contract'
import { formatHostSelector, hostMatchesSelector, type HostSelector } from './host-selector'
import { agentRefusal, type HostWithLogins } from './host-agent-fit'

/** A host as placement sees it: its registry view, its logins, and whether it answered just now. */
export type PlacementCandidate = HostWithLogins & {
  /** Why the host could not be asked about itself now; null when it answered or was not asked. */
  probeError: string | null
}

export type PlacementRequest = {
  selector: HostSelector
  weight: WorkWeight
  /** Hosts never to use, e.g. the one a lost worker ran on. */
  exclude?: readonly string[]
  /** The agent the work runs, when it runs one. */
  agent?: string | null
  /** This coordinator's own logins; null when unknown. */
  coordinatorLogins?: readonly HostLogin[] | null
}

export type PlacementVerdict =
  | { ok: true; ordered: PlacementCandidate[] }
  | { ok: false; reason: string }

/** Why the host cannot take this work, or null when it can. */
function refusal(
  host: PlacementCandidate,
  request: PlacementRequest,
  all: readonly PlacementCandidate[]
): string | null {
  if (host.leaseState !== null && host.leaseState !== 'live') {
    return `is ${host.leaseState}`
  }
  if (host.probeError !== null) {
    return `did not answer (${host.probeError})`
  }
  if (!host.accepts.includes(request.weight)) {
    return `does not accept ${request.weight} work`
  }
  const cap = effectiveMaxWorkers(host)
  if (cap !== null && host.load >= cap) {
    return `is full (${host.load}/${cap} workers)`
  }
  return request.agent
    ? agentRefusal(host, request.agent, all, request.coordinatorLogins ?? null)
    : null
}

/** Least loaded first; on a tie, keep work off the coordinator, then by name for a stable order. */
function compareCandidates(a: PlacementCandidate, b: PlacementCandidate): number {
  const aCoordinator = a.environmentId === COORDINATOR_HOST_ID ? 1 : 0
  const bCoordinator = b.environmentId === COORDINATOR_HOST_ID ? 1 : 0
  return a.load - b.load || aCoordinator - bCoordinator || a.name.localeCompare(b.name)
}

/**
 * Filter, then score (arch §5.5). Never places on a host whose lease is anything but live, and
 * fails fast with each matching host's reason instead of queueing on a dead or sleeping one.
 */
export function placeOnHosts(
  hosts: readonly PlacementCandidate[],
  request: PlacementRequest
): PlacementVerdict {
  const matching = hosts.filter(
    (host) =>
      hostMatchesSelector(host, request.selector) &&
      !(request.exclude ?? []).includes(host.environmentId)
  )
  const wanted = formatHostSelector(request.selector)
  if (matching.length === 0) {
    return { ok: false, reason: `No host matches --on ${wanted}.` }
  }
  const reasons: string[] = []
  const eligible: PlacementCandidate[] = []
  for (const host of matching) {
    const why = refusal(host, request, hosts)
    if (why === null) {
      eligible.push(host)
    } else {
      reasons.push(`${host.name} ${why}`)
    }
  }
  if (eligible.length === 0) {
    return {
      ok: false,
      reason: `No host can take ${request.weight} ${request.agent ? `${request.agent} ` : ''}work for --on ${wanted}: ${reasons.join('; ')}.`
    }
  }
  return { ok: true, ordered: eligible.toSorted(compareCandidates) }
}
