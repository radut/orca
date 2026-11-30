import {
  COORDINATOR_HOST_ID,
  effectiveMaxWorkers,
  type HostLogin,
  type WorkWeight
} from './host-registry-contract'
import { formatHostSelector, hostMatchesSelector, type HostSelector } from './host-selector'
import { agentRefusal, type HostWithLogins } from './host-agent-fit'
import type { WorkNeeds } from './host-resources-contract'
import { fitSummary, hostUtilization, resourceRefusal, type HostFit } from './host-resource-fit'

/** A host as placement sees it: its registry view, its logins, and whether it answered just now. */
export type PlacementCandidate = HostWithLogins & {
  /** Why the host could not be asked about itself now; null when it answered or was not asked. */
  probeError: string | null
  /** Resources, commitments, locality and cost; absent where placement checks workers only. */
  fit?: HostFit
}

export type PlacementRequest = {
  selector: HostSelector
  weight: WorkWeight
  /** What the work is expected to use; resources are not checked without it. */
  needs?: WorkNeeds
  /** Resource reports older than this (ms since epoch) are not fitted against. */
  reportsNotBefore?: number
  /** Hosts never to use, e.g. the one a lost worker ran on. */
  exclude?: readonly string[]
  /** The agent the work runs, when it runs one. */
  agent?: string | null
  /** This coordinator's own logins; null when unknown. */
  coordinatorLogins?: readonly HostLogin[] | null
}

/** One host the selector matched: why it was refused, or (when it fits) why it fits. */
export type PlacementConsidered = {
  environmentId: string
  name: string
  refusal: string | null
  summary: string
}

export type PlacementVerdict =
  | { ok: true; ordered: PlacementCandidate[]; considered: PlacementConsidered[] }
  | { ok: false; reason: string; considered: PlacementConsidered[] }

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
    return host.environmentId === COORDINATOR_HOST_ID
      ? `is the coordinator and accepts ${host.accepts.join('/') || 'no'} work only`
      : `does not accept ${request.weight} work`
  }
  const cap = effectiveMaxWorkers(host)
  if (cap !== null && host.load >= cap) {
    return `is full (${host.load}/${cap} workers)`
  }
  const reportedAt = host.fit?.reportedAt ? Date.parse(host.fit.reportedAt) : null
  if (
    request.needs &&
    host.fit?.resources &&
    request.reportsNotBefore !== undefined &&
    (reportedAt === null || reportedAt < request.reportsNotBefore)
  ) {
    const age =
      reportedAt === null ? 'never' : `${Math.round((Date.now() - reportedAt) / 1000)} s ago`
    return `has no fresh resources report (last ${age})`
  }
  const noRoom = request.needs && host.fit ? resourceRefusal(host.fit, request.needs) : null
  if (noRoom) {
    return noRoom
  }
  return request.agent
    ? agentRefusal(host, request.agent, all, request.coordinatorLogins ?? null)
    : null
}

function utilization(host: PlacementCandidate): number {
  return hostUtilization(host.load, effectiveMaxWorkers(host), host.fit)
}

/**
 * Arch §8.9 score, in order: the work's repo or caches there, then the idlest (busiest of
 * workers, CPU and RAM), then fixed hosts before elastic ones; on a tie, fewer workers, work kept
 * off the coordinator, then by name for a stable order.
 */
export function compareCandidates(a: PlacementCandidate, b: PlacementCandidate): number {
  const aCoordinator = a.environmentId === COORDINATOR_HOST_ID ? 1 : 0
  const bCoordinator = b.environmentId === COORDINATOR_HOST_ID ? 1 : 0
  return (
    (b.fit?.locality ?? 0) - (a.fit?.locality ?? 0) ||
    utilization(a) - utilization(b) ||
    (a.fit?.costRank ?? 0) - (b.fit?.costRank ?? 0) ||
    a.load - b.load ||
    aCoordinator - bCoordinator ||
    a.name.localeCompare(b.name)
  )
}

/** Why a fitting host ranked below the chosen one, for the explanation table. */
export function rankedBelowReason(chosen: PlacementCandidate, other: PlacementCandidate): string {
  if ((other.fit?.locality ?? 0) < (chosen.fit?.locality ?? 0)) {
    return `${chosen.name} has the work's repo or caches`
  }
  const busier = utilization(other) - utilization(chosen)
  if (busier > 0) {
    return `busier than ${chosen.name} (${Math.round(utilization(other) * 100)}% vs ${Math.round(utilization(chosen) * 100)}%)`
  }
  if ((other.fit?.costRank ?? 0) > (chosen.fit?.costRank ?? 0)) {
    return `dearer (${other.fit?.costRank === 2 ? 'a pool would make it' : 'elastic'}), ${chosen.name} fits`
  }
  return other.environmentId === COORDINATOR_HOST_ID
    ? 'work is kept off the coordinator when another host fits'
    : `ranked after ${chosen.name}`
}

/**
 * Filter, then score (arch §5.5, §8.9). Never places on a host whose lease is anything but live or
 * that lacks room for the work's needs, and fails fast with each matching host's reason instead of
 * queueing on a dead or sleeping one.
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
    return { ok: false, reason: `No host matches --on ${wanted}.`, considered: [] }
  }
  const considered: PlacementConsidered[] = []
  const reasons: string[] = []
  const eligible: PlacementCandidate[] = []
  for (const host of matching) {
    const why = refusal(host, request, hosts)
    considered.push({
      environmentId: host.environmentId,
      name: host.name,
      refusal: why,
      summary: fitSummary(host.fit, request.needs, host.load, effectiveMaxWorkers(host))
    })
    if (why === null) {
      eligible.push(host)
    } else {
      reasons.push(`${host.name} ${why}`)
    }
  }
  if (eligible.length === 0) {
    return {
      ok: false,
      reason: `No host can take ${request.weight} ${request.agent ? `${request.agent} ` : ''}work for --on ${wanted}: ${reasons.join('; ')}.`,
      considered
    }
  }
  return { ok: true, ordered: eligible.toSorted(compareCandidates), considered }
}
