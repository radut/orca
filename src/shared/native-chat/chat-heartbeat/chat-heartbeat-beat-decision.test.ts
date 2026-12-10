import { describe, expect, it } from 'vitest'
import { isChatHeartbeatDue } from './chat-heartbeat-beat-decision'

const heartbeat = { everyMs: 600_000, startedAt: 1_000_000, lastBeatAt: null }

describe('isChatHeartbeatDue', () => {
  it('beats once the agent has sat idle a full interval since its turn ended', () => {
    const agent = { state: 'done' as const, stateStartedAt: 2_000_000 }
    expect(isChatHeartbeatDue({ heartbeat, agent, inputHeld: false, now: 2_599_999 })).toBe(false)
    expect(isChatHeartbeatDue({ heartbeat, agent, inputHeld: false, now: 2_600_000 })).toBe(true)
  })

  it('waits a full interval after the last beat, even when the agent never took a turn', () => {
    const agent = { state: 'done' as const, stateStartedAt: 0 }
    const beaten = { ...heartbeat, lastBeatAt: 5_000_000 }
    expect(isChatHeartbeatDue({ heartbeat: beaten, agent, inputHeld: false, now: 5_300_000 })).toBe(
      false
    )
    expect(isChatHeartbeatDue({ heartbeat: beaten, agent, inputHeld: false, now: 5_600_000 })).toBe(
      true
    )
  })

  it('skips mid-turn, open questions, permission prompts, held input and closed chats', () => {
    const now = 9_000_000
    for (const state of ['working', 'waiting', 'blocked'] as const) {
      const agent = { state, stateStartedAt: 0 }
      expect(isChatHeartbeatDue({ heartbeat, agent, inputHeld: false, now })).toBe(false)
    }
    const idle = { state: 'done' as const, stateStartedAt: 0 }
    expect(isChatHeartbeatDue({ heartbeat, agent: idle, inputHeld: true, now })).toBe(false)
    expect(isChatHeartbeatDue({ heartbeat, agent: null, inputHeld: false, now })).toBe(false)
  })
})
