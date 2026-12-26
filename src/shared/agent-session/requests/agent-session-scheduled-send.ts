// A message sent later is a queued card the host holds until its time. The time rides in the
// card's hold reason, so an older host reads it as a plain hold and never sends it by itself.

const SCHEDULED_PREFIX = 'scheduled:'
const MISSED_PREFIX = 'scheduled_missed:'

/** Due this long ago still sends by itself; later it waits as missed. */
export const SCHEDULED_SEND_GRACE_MS = 10 * 60_000
/** Furthest ahead a send can be set. */
export const SCHEDULED_SEND_MAX_AHEAD_MS = 366 * 24 * 60 * 60_000

export type ScheduledSendHold = { at: number; missed: boolean }
export type ScheduledSendHoldReason = `scheduled:${number}` | `scheduled_missed:${number}`

export function scheduledSendHoldReason(at: number, missed = false): ScheduledSendHoldReason {
  return missed ? `scheduled_missed:${Math.trunc(at)}` : `scheduled:${Math.trunc(at)}`
}

export function readScheduledSendHold(reason: string | null | undefined): ScheduledSendHold | null {
  if (!reason) {
    return null
  }
  const missed = reason.startsWith(MISSED_PREFIX)
  if (!missed && !reason.startsWith(SCHEDULED_PREFIX)) {
    return null
  }
  const digits = reason.slice(missed ? MISSED_PREFIX.length : SCHEDULED_PREFIX.length)
  const at = /^[1-9]\d{0,15}$/.test(digits) ? Number(digits) : 0
  return Number.isSafeInteger(at) && at > 0 ? { at, missed } : null
}

/** Why a requested time cannot be used, or null when it can. */
export function scheduledSendTimeRefusal(at: number, now: number): 'past' | 'tooFar' | null {
  if (!Number.isSafeInteger(at) || at <= now) {
    return 'past'
  }
  return at - now > SCHEDULED_SEND_MAX_AHEAD_MS ? 'tooFar' : null
}

/** What the host does with a scheduled card now: wait, send it, or mark it missed. */
export function scheduledSendDue(hold: ScheduledSendHold, now: number): 'wait' | 'send' | 'missed' {
  if (hold.missed || hold.at > now) {
    return 'wait'
  }
  return now - hold.at > SCHEDULED_SEND_GRACE_MS ? 'missed' : 'send'
}
