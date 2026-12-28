/** Thresholds the setting offers, in percent of the context window. */
export const CONTEXT_WINDOW_ALERT_PERCENT_OPTIONS = [50, 60, 70, 80, 90] as const

export const DEFAULT_CONTEXT_WINDOW_ALERT_PERCENT = 80

/** A stored threshold, or null (off) for anything outside 1-100. */
export function normalizeContextWindowAlertPercent(raw: unknown, fallback: number | null) {
  if (raw === null) {
    return null
  }
  return typeof raw === 'number' && Number.isInteger(raw) && raw >= 1 && raw <= 100 ? raw : fallback
}

/** One alert per crossing: a chat re-arms only after a reading below the threshold (e.g. after compaction). */
export class ContextWindowAlertArming {
  private readonly alerted = new Set<string>()

  observe(sessionId: string, percentage: number, threshold: number): boolean {
    if (percentage < threshold) {
      this.alerted.delete(sessionId)
      return false
    }
    if (this.alerted.has(sessionId)) {
      return false
    }
    this.alerted.add(sessionId)
    return true
  }
}
