import type { DashboardBucket } from '../../../../shared/agent-status/presentation/dashboard-snapshot'

export type AgentWallOrderInput = {
  paneKey: string
  bucket: DashboardBucket
  stateChangedAt: number
}

const BUCKET_RANK: Record<DashboardBucket, number> = { attention: 0, done: 1, working: 2, idle: 3 }

/** Needs-you first, longest waiting first; then newly finished, then working, then idle, newest first. */
export function agentWallOrder(cards: readonly AgentWallOrderInput[]): string[] {
  return [...cards]
    .sort((a, b) => {
      const rank = BUCKET_RANK[a.bucket] - BUCKET_RANK[b.bucket]
      if (rank !== 0) {
        return rank
      }
      // 0 means unknown; it must not pass for the longest wait.
      const known = Number(b.stateChangedAt > 0) - Number(a.stateChangedAt > 0)
      if (known !== 0) {
        return known
      }
      const age =
        a.bucket === 'attention'
          ? a.stateChangedAt - b.stateChangedAt
          : b.stateChangedAt - a.stateChangedAt
      return age !== 0 ? age : a.paneKey.localeCompare(b.paneKey)
    })
    .map((card) => card.paneKey)
}

/** Keeps surviving tiles where they were; new tiles join at the end and gone ones drop out. */
export function holdAgentWallOrder(held: readonly string[], sorted: readonly string[]): string[] {
  const present = new Set(sorted)
  const kept = held.filter((key) => present.has(key))
  const keptSet = new Set(kept)
  return [...kept, ...sorted.filter((key) => !keptSet.has(key))]
}

function sameKeys(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((key, index) => key === b[index])
}

export type AgentWallHeldOrder = { order: string[]; scope: string }

/** Pure next order: while `hold` is on and the filter `scope` is unchanged, tiles only join or leave,
 *  never reshuffle. Returns `held.order` itself when nothing moved, so memoized readers stay quiet. */
export function nextAgentWallOrder(
  cards: readonly AgentWallOrderInput[],
  held: AgentWallHeldOrder,
  hold: boolean,
  scope: string
): string[] {
  const sorted = agentWallOrder(cards)
  const next = hold && scope === held.scope ? holdAgentWallOrder(held.order, sorted) : sorted
  return sameKeys(next, held.order) ? held.order : next
}
