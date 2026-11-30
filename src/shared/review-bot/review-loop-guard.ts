// The hard loop guard (always on): a fix round that changed nothing, or left every finding it was asked to
// fix in place, stops unattended reviews of that workspace until the owner answers.

/** A fix round in flight: what it was asked to fix, and the tree it started from. */
export type OpenFixRound = {
  addressed: readonly string[]
  treeBefore: string
  headBefore: string
}

export type ReviewAfterFix = {
  tree: string
  head: string
  /** Fingerprints the new review found; empty when it was skipped for an unchanged tree. */
  fingerprints: readonly string[]
}

export type LoopGuardVerdict =
  | { trip: false; fixed: string[]; remaining: string[] }
  | { trip: true; reason: 'no_change' | 'same_findings'; remaining: string[] }

export function judgeFixRound(round: OpenFixRound, review: ReviewAfterFix): LoopGuardVerdict {
  const found = new Set(review.fingerprints)
  const remaining = round.addressed.filter((fingerprint) => found.has(fingerprint))
  if (review.tree === round.treeBefore && review.head === round.headBefore) {
    return { trip: true, reason: 'no_change', remaining }
  }
  if (round.addressed.length > 0 && remaining.length === round.addressed.length) {
    return { trip: true, reason: 'same_findings', remaining }
  }
  const left = new Set(remaining)
  return {
    trip: false,
    fixed: round.addressed.filter((fingerprint) => !left.has(fingerprint)),
    remaining
  }
}

/** Why the guard stopped, in the owner's words. */
export function loopGuardReasonText(reason: 'no_change' | 'same_findings', count: number): string {
  return reason === 'no_change'
    ? 'The fix round changed nothing, so the same review would run again.'
    : `The fix round left all ${count} findings it was asked to fix unchanged.`
}
