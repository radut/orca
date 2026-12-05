import type { SpaceReclaimCandidate } from '../../../shared/workspace-disk-space/space-reclaim-types'

/**
 * How the host undoes one candidate. Only plans from this process's last scan are ever applied,
 * so a client can name a candidate but never a path.
 */
export type SpaceReclaimRemoval =
  | { kind: 'none' }
  | { kind: 'git-worktree'; worktreePath: string; gitCwd: string }
  | { kind: 'clone'; path: string }
  | { kind: 'folder'; path: string }
  | { kind: 'paths'; paths: string[] }

export type SpaceReclaimPlan = {
  candidate: SpaceReclaimCandidate
  removal: SpaceReclaimRemoval
}

let lastScanPlans = new Map<string, SpaceReclaimPlan>()

export function rememberSpaceReclaimPlans(plans: readonly SpaceReclaimPlan[]): void {
  lastScanPlans = new Map(plans.map((plan) => [plan.candidate.id, plan]))
}

export function takeSpaceReclaimPlan(candidateId: string): SpaceReclaimPlan | null {
  const plan = lastScanPlans.get(candidateId) ?? null
  lastScanPlans.delete(candidateId)
  return plan
}
