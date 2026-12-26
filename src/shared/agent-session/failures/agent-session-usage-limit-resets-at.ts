// Kept apart from agent-session-usage-limit so workers that only parse limits skip its date formatting.

/** Past this, a reset time is not one a person waits for, so the words leave it out. */
const MAX_RESET_WAIT_MS = 31 * 24 * 60 * 60 * 1000

/** A reset time worth saying, as epoch ms: finite, positive and within a month of `now`. */
export function usageLimitResetsAt(value: unknown, now: number): number | undefined {
  return typeof value === 'number' &&
    Number.isFinite(value) &&
    value > 0 &&
    value - now <= MAX_RESET_WAIT_MS
    ? value
    : undefined
}
