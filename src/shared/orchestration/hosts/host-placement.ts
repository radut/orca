import { COORDINATOR_HOST_ID, type RegisteredHost, type WorkWeight } from './host-registry-contract'
import { formatHostSelector, hostMatchesSelector, type HostSelector } from './host-selector'

/** A host as placement sees it: its registry view plus whether it answered just now. */
export type PlacementCandidate = RegisteredHost & {
  /** Why the host could not be asked about itself now; null when it answered or was not asked. */
  probeError: string | null
}

export type PlacementRequest = {
  selector: HostSelector
  weight: WorkWeight
  /** Hosts never to use, e.g. the one a lost worker ran on. */
  exclude?: readonly string[]
}

export type PlacementVerdict =
  | { ok: true; ordered: PlacementCandidate[] }
  | { ok: false; reason: string }

/** Why the host cannot take this work, or null when it can. */
function refusal(host: PlacementCandidate, request: PlacementRequest): string | null {
  if (host.leaseState !== null && host.leaseState !== 'live') {
    return `is ${host.leaseState}`
  }
  if (host.probeError !== null) {
    return `did not answer (${host.probeError})`
  }
  if (!host.accepts.includes(request.weight)) {
    return `does not accept ${request.weight} work`
  }
  if (host.maxWorkers !== null && host.load >= host.maxWorkers) {
    return `is full (${host.load}/${host.maxWorkers} workers)`
  }
  return null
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
    const why = refusal(host, request)
    if (why === null) {
      eligible.push(host)
    } else {
      reasons.push(`${host.name} ${why}`)
    }
  }
  if (eligible.length === 0) {
    return {
      ok: false,
      reason: `No host can take ${request.weight} work for --on ${wanted}: ${reasons.join('; ')}.`
    }
  }
  return { ok: true, ordered: eligible.toSorted(compareCandidates) }
}
