// A message held while the host was low on memory is a queued card whose hold reason carries when
// it was held, so the host releases the oldest first. Older hosts and clients read a plain hold.

const MEMORY_HOLD_PREFIX = 'memory_low:'

export type MemoryHoldReason = `memory_low:${number}`

export function memoryHoldReason(since: number): MemoryHoldReason {
  return `memory_low:${Math.trunc(since)}`
}

/** When the card was held, or null when the reason is not a memory hold. */
export function readMemoryHold(reason: string | null | undefined): { since: number } | null {
  if (!reason?.startsWith(MEMORY_HOLD_PREFIX)) {
    return null
  }
  const digits = reason.slice(MEMORY_HOLD_PREFIX.length)
  const since = /^[1-9]\d{0,15}$/.test(digits) ? Number(digits) : 0
  return Number.isSafeInteger(since) && since > 0 ? { since } : null
}
