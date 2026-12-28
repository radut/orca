import { describe, expect, it } from 'vitest'
import {
  SCHEDULED_SEND_GRACE_MS,
  readScheduledSendHold,
  scheduledSendDue,
  scheduledSendHoldReason
} from './agent-session-scheduled-send'
import { queuedMessagePausedReasonFields } from './agent-session-queued-message-wire'

// The send time lives in a stored hold reason, read back by hosts and clients of either age.
describe('scheduled send hold', () => {
  const at = 1_900_000_000_000

  it('round-trips its time through the hold reason and the published card', () => {
    expect(readScheduledSendHold(scheduledSendHoldReason(at))).toEqual({ at, missed: false })
    expect(readScheduledSendHold(scheduledSendHoldReason(at, true))).toEqual({ at, missed: true })
    expect(queuedMessagePausedReasonFields(`scheduled:${at}`)).toEqual({
      pausedReason: `scheduled:${at}`
    })
    for (const other of [null, 'send_failed_x', 'scheduled:', 'scheduled:-5', 'scheduled:1e3']) {
      expect(readScheduledSendHold(other)).toBeNull()
    }
    expect(queuedMessagePausedReasonFields('scheduled:soon')).toEqual({})
  })

  it('sends within the grace and never later by itself', () => {
    expect(scheduledSendDue({ at, missed: false }, at - 1)).toBe('wait')
    expect(scheduledSendDue({ at, missed: false }, at + SCHEDULED_SEND_GRACE_MS)).toBe('send')
    expect(scheduledSendDue({ at, missed: false }, at + SCHEDULED_SEND_GRACE_MS + 1)).toBe('missed')
    expect(scheduledSendDue({ at, missed: true }, at + 1)).toBe('wait')
  })
})
