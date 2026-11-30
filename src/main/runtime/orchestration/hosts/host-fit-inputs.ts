import type { OrchestrationDb } from '../db/orchestration-db'
import { listActiveNeeds, readResourcePolicy } from '../db/hosts/host-work-needs-store'
import { activeHostWork, hostRepoKey, linkedCheckout } from '../db/hosts/host-repo-store'
import { listPoolMembers } from '../db/hosts/host-pool-store'
import type { PlacementCandidate } from '../../../../shared/orchestration/hosts/host-placement'
import type { HostFit } from '../../../../shared/orchestration/hosts/host-resource-fit'
import {
  UNRECORDED_WORK_NEEDS,
  type HostCommitments
} from '../../../../shared/orchestration/hosts/host-resources-contract'
import { hostHolds } from './host-placement-holds'

/** What the work is for, so hosts that already hold its repo or project rank first. */
export type WorkLocality = {
  /** The host repo the start names (--repo). */
  hostRepo?: string | null
  /** The caller's workspace a new-child start grows from. */
  callerWorktree?: string | null
}

// Memory a just-started agent has not grown into yet: work placed this soon before a report is
// counted as not shown in it.
const UNSEEN_GRACE_MS = 2 * 60_000

function commitmentsFor(
  db: OrchestrationDb,
  host: PlacementCandidate,
  observedAt: string | null
): HostCommitments {
  const active = listActiveNeeds(db, host.environmentId)
  const keys = new Set(active.map((a) => a.key))
  const seenBefore = observedAt ? Date.parse(observedAt) - UNSEEN_GRACE_MS : Infinity
  // Running work placed before needs were recorded counts at the agent default.
  const unrecorded = Math.max(0, host.load - active.length)
  let committedRamMib = unrecorded * UNRECORDED_WORK_NEEDS.ramMib
  let committedDiskMib = unrecorded * UNRECORDED_WORK_NEEDS.diskMib
  let unseenRamMib = 0
  let unseenDiskMib = 0
  for (const work of active) {
    committedRamMib += work.ramMib
    committedDiskMib += work.diskMib
    if (!(Date.parse(work.placedAt) < seenBefore)) {
      unseenRamMib += work.ramMib
      unseenDiskMib += work.diskMib
    }
  }
  for (const hold of hostHolds(host.environmentId)) {
    // A start still in flight whose needs are already recorded as running counts once.
    if (!hold.needs || (hold.key !== undefined && keys.has(hold.key))) {
      continue
    }
    committedRamMib += hold.needs.ramMib
    committedDiskMib += hold.needs.diskMib
    unseenRamMib += hold.needs.ramMib
    unseenDiskMib += hold.needs.diskMib
  }
  return { committedRamMib, committedDiskMib, unseenRamMib, unseenDiskMib }
}

function localityOf(
  db: OrchestrationDb,
  host: PlacementCandidate,
  work: WorkLocality
): { locality: number; note: string | null } {
  const notes: string[] = []
  let locality = 0
  const repo = work.hostRepo ? hostRepoKey(work.hostRepo) : null
  if (repo && linkedCheckout(db, host.environmentId, repo)) {
    locality += 2
    notes.push(`has ${repo} checked out`)
  }
  const projectWork = activeHostWork(db, host.environmentId).filter(
    (w) =>
      (repo !== null && w.hostRepo !== null && hostRepoKey(w.hostRepo) === repo) ||
      (!!work.callerWorktree && w.callerWorktree === work.callerWorktree)
  ).length
  if (projectWork > 0) {
    locality += 1
    notes.push(`runs ${projectWork} of the project's workers`)
  }
  if (host.facts?.resources?.pnpmStore) {
    locality += 1
    notes.push('warm pnpm store')
  }
  return { locality, note: notes.length > 0 ? notes.join(', ') : null }
}

/**
 * Adds what §8.9 scoring reads to each host: its reported resources, the owner's reserve and disk
 * floor, the needs of this coordinator's work there (recorded, in flight, or defaulted), the work's
 * locality, and its cost (fixed before elastic). Call before withInFlight: load must be the
 * recorded work only, as holds are counted by their needs here.
 */
export function withHostFits(
  db: OrchestrationDb,
  hosts: readonly PlacementCandidate[],
  work: WorkLocality
): PlacementCandidate[] {
  const elastic = new Set(
    listPoolMembers(db).flatMap((m) => (m.environmentId ? [m.environmentId] : []))
  )
  return hosts.map((host) => {
    const { locality, note } = localityOf(db, host, work)
    const fit: HostFit = {
      resources: host.facts?.resources ?? null,
      policy: readResourcePolicy(db, host.environmentId),
      commitments: commitmentsFor(db, host, host.facts?.observedAt ?? null),
      locality,
      localityNote: note,
      costRank: elastic.has(host.environmentId) || host.hostClass === 'ephemeral' ? 1 : 0
    }
    return { ...host, fit }
  })
}
