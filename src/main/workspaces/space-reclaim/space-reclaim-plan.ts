import type { SpaceReclaimCandidate } from '../../../shared/workspace-disk-space/space-reclaim-types'

/**
 * How the host undoes one candidate. Only plans from this process's last scan are ever applied,
 * so a client can name a candidate but never a path. `root` is the folder the target must still
 * sit under (by real path) at removal; `idleDays` the quiet time it must still show.
 */
export type SpaceReclaimRemoval =
  | { kind: 'none' }
  | { kind: 'git-worktree'; worktreePath: string; gitCwd: string }
  | { kind: 'clone'; path: string; root: string; idleDays: number }
  | { kind: 'folder'; path: string; root: string; idleDays: number }
  | { kind: 'paths'; paths: string[]; root: string; idleDays: number | null }

export type SpaceReclaimPlan = {
  candidate: SpaceReclaimCandidate
  removal: SpaceReclaimRemoval
}

/** A scan older than this is stale: apply refuses and the client scans again. */
export const SPACE_RECLAIM_PLAN_MAX_AGE_MS = 30 * 60_000

let lastScan: { at: number; plans: Map<string, SpaceReclaimPlan> } = { at: 0, plans: new Map() }

export function rememberSpaceReclaimPlans(
  plans: readonly SpaceReclaimPlan[],
  at = Date.now()
): void {
  lastScan = { at, plans: new Map(plans.map((plan) => [plan.candidate.id, plan])) }
}

export function takeSpaceReclaimPlan(
  candidateId: string,
  now = Date.now()
): SpaceReclaimPlan | null {
  if (now - lastScan.at > SPACE_RECLAIM_PLAN_MAX_AGE_MS) {
    return null
  }
  const plan = lastScan.plans.get(candidateId) ?? null
  lastScan.plans.delete(candidateId)
  return plan
}
