import { createElement } from 'react'
import { act, create, type ReactTestInstance } from 'react-test-renderer'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { RuntimeWorktreeAgentRow } from '../../../../../src/shared/worktree/catalog/runtime-worktree-contracts'
import { WorktreeAgentRow } from './WorktreeAgentRow'

vi.mock('react-native', () => ({
  StyleSheet: { create: <T,>(styles: T) => styles },
  Pressable: 'Pressable',
  Text: 'Text',
  View: 'View'
}))
vi.mock('../../../agents/presentation/AgentStateDot', () => ({ AgentStateDot: () => null }))
vi.mock('../../../components/icons/MobileAgentIcon', () => ({ MobileAgentIcon: () => null }))

const agent: RuntimeWorktreeAgentRow = {
  paneKey: 'tab:leaf',
  parentPaneKey: null,
  state: 'done',
  agentType: 'claude',
  prompt: 'Review the gateway',
  taskTitle: null,
  displayName: null,
  lastAssistantMessage: null,
  toolName: null,
  toolInput: null,
  interrupted: false,
  stateStartedAt: 1_000,
  updatedAt: 1_000
}

const press = (node: ReactTestInstance) =>
  act(() => node.props.onPress({ stopPropagation: () => {} }))

describe('WorktreeAgentRow child toggle', () => {
  const renderers: ReturnType<typeof create>[] = []

  afterEach(() => {
    act(() => renderers.forEach((renderer) => renderer.unmount()))
    renderers.length = 0
  })

  function render(onPress?: (paneKey: string) => void) {
    const onToggle = vi.fn()
    let renderer!: ReturnType<typeof create>
    act(() => {
      renderer = create(
        createElement(WorktreeAgentRow, {
          agent,
          depth: 0,
          now: 2_000,
          unvisited: false,
          onPress,
          childToggle: { count: 2, expanded: true, onToggle }
        })
      )
      renderers.push(renderer)
    })
    const pressables = renderer.root.findAll((node) => String(node.type) === 'Pressable')
    const timeToggle = renderer.root.findAll(
      (node) => String(node.type) === 'Text' && node.props.children === 'just now'
    )[0]!.parent!
    return { onToggle, outer: pressables[0]!, timeToggle }
  }

  it('toggles from the time beside the chevron while the row still opens the agent', () => {
    const onPress = vi.fn()
    const { onToggle, outer, timeToggle } = render(onPress)
    expect(String(timeToggle.type)).toBe('Pressable')
    press(timeToggle)
    expect(onToggle).toHaveBeenCalledTimes(1)
    expect(onPress).not.toHaveBeenCalled()
    press(outer)
    expect(onPress).toHaveBeenCalledWith('tab:leaf')
    expect(onToggle).toHaveBeenCalledTimes(1)
  })

  it('toggles from anywhere on a row that has nothing to open', () => {
    const { onToggle, outer, timeToggle } = render(undefined)
    expect(outer).not.toBe(timeToggle)
    press(outer)
    expect(onToggle).toHaveBeenCalledTimes(1)
  })
})
