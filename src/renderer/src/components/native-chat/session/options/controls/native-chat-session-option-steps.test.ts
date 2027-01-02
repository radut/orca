import { describe, expect, it } from 'vitest'
import type { SessionOptionDescriptor } from '../../../../../../../shared/native-chat/input/native-chat-session-options'
import type { AgentChatPermissionMode } from '../../../../../../../shared/agent-launch/permissions/agent-chat-permission-mode'
import { nextChatModeStop, steppedEffortLevel } from './native-chat-session-option-steps'

function select(
  id: string,
  currentValue: string | undefined,
  values: string[]
): SessionOptionDescriptor {
  return {
    id,
    label: id,
    category: 'mode',
    kind: {
      type: 'select',
      currentValue,
      choices: values.map((value) => ({ value, label: value }))
    },
    valueSource: 'reported',
    transport: 'agent-session',
    settable: true
  }
}

const plan = (on: boolean) =>
  select('interactionMode', on ? 'plan' : 'default', ['default', 'plan'])

function cycle(modes: AgentChatPermissionMode[], start: string, presses: number) {
  let current = start
  let planOn = false
  const seen: string[] = []
  for (let i = 0; i < presses; i++) {
    const next = nextChatModeStop({
      modes,
      current,
      reported: undefined,
      interaction: plan(planOn)
    })
    if (!next) {
      throw new Error('no step')
    }
    for (const write of next.writes) {
      if (write.id === 'interactionMode') {
        planOn = write.value === 'plan'
      } else {
        current = write.value
      }
    }
    seen.push(next.stop)
  }
  return seen
}

describe('nextChatModeStop', () => {
  it('cycles Claude in Claude Code order through plan, wrapping', () => {
    expect(cycle(['ask', 'accept-edits', 'auto', 'full-access'], 'ask', 5)).toEqual([
      'accept-edits',
      'plan',
      'auto',
      'full-access',
      'ask'
    ])
  })

  it('skips modes Codex lacks', () => {
    expect(cycle(['ask', 'auto', 'full-access'], 'ask', 4)).toEqual([
      'plan',
      'auto',
      'full-access',
      'ask'
    ])
  })

  it('leaves plan and sets the next mode in one step', () => {
    expect(
      nextChatModeStop({
        modes: ['ask', 'accept-edits', 'auto'],
        current: 'accept-edits',
        reported: undefined,
        interaction: plan(true)
      })
    ).toEqual({
      stop: 'auto',
      writes: [
        { id: 'interactionMode', value: 'default' },
        { id: 'permissionMode', value: 'auto' }
      ]
    })
  })

  it('has nothing to cycle with a single mode and no plan', () => {
    expect(
      nextChatModeStop({
        modes: ['ask'],
        current: 'ask',
        reported: undefined,
        interaction: undefined
      })
    ).toBeNull()
  })
})

describe('steppedEffortLevel', () => {
  const levels = ['low', 'medium', 'high', 'max']

  it('steps one level and stops at either end', () => {
    expect(steppedEffortLevel(select('effort', 'medium', levels), 1)?.value).toBe('high')
    expect(steppedEffortLevel(select('effort', 'medium', levels), -1)?.value).toBe('low')
    expect(steppedEffortLevel(select('effort', 'max', levels), 1)).toBeNull()
    expect(steppedEffortLevel(select('effort', 'low', levels), -1)).toBeNull()
  })

  it('does not guess from an unknown level', () => {
    expect(steppedEffortLevel(select('effort', undefined, levels), 1)).toBeNull()
  })
})
