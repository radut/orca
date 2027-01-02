import { describe, expect, it } from 'vitest'
import { UsageLimitHandOffClaims, usageLimitHandOffWindow } from './usage-limit-hand-off-window'

const NOW = 1_800_000_000_000

function waiting(turnItemId: string, resetsAt: number, state: 'scheduled' | 'off' | 'cancelled') {
  return { usageLimitContinue: { turnItemId, resetsAt, state } }
}

describe('at most one automatic hand-off per chat per limit window', () => {
  it('claims a stop once, whatever its later states, and the next stop again', () => {
    const claims = new UsageLimitHandOffClaims()
    const handOffs: string[] = []
    const observe = (sessionId: string, summary: ReturnType<typeof waiting>, cancel?: string) => {
      const window = usageLimitHandOffWindow(
        summary,
        cancel ? { turnItemId: cancel } : undefined,
        NOW
      )
      if (window && claims.claim(sessionId, window)) {
        handOffs.push(`${sessionId}:${window.turnItemId}`)
      }
    }
    observe('chat-a', waiting('turn-1', NOW + 60_000, 'scheduled'))
    // The hand-off's own cancel, then a person resuming auto-continue, then a moved reset.
    observe('chat-a', waiting('turn-1', NOW + 60_000, 'cancelled'), 'turn-1')
    observe('chat-a', waiting('turn-1', NOW + 60_000, 'scheduled'))
    observe('chat-a', waiting('turn-1', NOW + 120_000, 'off'))
    // A stop already past its reset continues by itself; another chat's stop is its own.
    observe('chat-a', waiting('turn-2', NOW - 1, 'scheduled'))
    observe('chat-b', waiting('turn-1', NOW + 60_000, 'off'))
    // A later stop of the same chat is a new window.
    observe('chat-a', waiting('turn-3', NOW + 60_000, 'scheduled'))
    expect(handOffs).toEqual(['chat-a:turn-1', 'chat-b:turn-1', 'chat-a:turn-3'])
  })
})
