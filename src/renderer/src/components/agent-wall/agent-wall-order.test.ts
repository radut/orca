import { describe, expect, it } from 'vitest'
import { nextAgentWallOrder, type AgentWallOrderInput } from './agent-wall-order'

const card = (
  paneKey: string,
  bucket: AgentWallOrderInput['bucket'],
  stateChangedAt: number
): AgentWallOrderInput => ({ paneKey, bucket, stateChangedAt })

describe('agent wall order', () => {
  it('sorts by need, and holds positions while the user is inside the wall', () => {
    const cards = [
      card('idle', 'idle', 50),
      card('work', 'working', 40),
      card('ask-new', 'attention', 30),
      card('unknown', 'attention', 0),
      card('done', 'done', 20),
      card('ask-old', 'attention', 10)
    ]
    const first = nextAgentWallOrder(cards, { order: [], scope: 's' }, false, 's')
    expect(first).toEqual(['ask-old', 'ask-new', 'unknown', 'done', 'work', 'idle'])

    const changed = [
      card('idle', 'attention', 60),
      card('work', 'done', 70),
      card('ask-new', 'attention', 30),
      card('fresh', 'attention', 5)
    ]
    const held = { order: first, scope: 's' }
    expect(nextAgentWallOrder(changed, held, true, 's')).toEqual([
      'ask-new',
      'work',
      'idle',
      'fresh'
    ])
    expect(nextAgentWallOrder(changed, held, true, 'other-filter')).toEqual([
      'fresh',
      'ask-new',
      'idle',
      'work'
    ])
    expect(nextAgentWallOrder(changed, held, false, 's')).toEqual([
      'fresh',
      'ask-new',
      'idle',
      'work'
    ])
  })
})
