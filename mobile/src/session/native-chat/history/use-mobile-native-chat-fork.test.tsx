import { act, create } from 'react-test-renderer'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AI_VAULT_TERMINAL_FORK_CUT_CAPABILITY } from '../../../../../src/shared/ai-vault/resume/ai-vault-resume-preparation'
import type { NativeChatMessage } from '../../../../../src/shared/native-chat/native-chat-types'
import type { MobileNativeChatFork } from './mobile-native-chat-fork-contract'
import { useMobileNativeChatFork } from './use-mobile-native-chat-fork'

vi.mock('react-native', () => ({}))

function message(id: string, role: 'user' | 'assistant'): NativeChatMessage {
  return {
    id,
    role,
    blocks: [{ type: 'text', text: `${role} words` }],
    timestamp: null,
    source: 'transcript'
  }
}

const messages = [
  message('u1', 'user'),
  message('a1', 'assistant'),
  message('u2', 'user'),
  message('a2', 'assistant')
]

let root: { unmount: () => void } | null = null

afterEach(() => {
  act(() => root?.unmount())
  root = null
})

// The hook releases its gate a few promise hops after the run resolves.
async function settle(finish?: () => void): Promise<void> {
  await act(async () => {
    finish?.()
    await new Promise((resolve) => setImmediate(resolve))
  })
}

function mountFork(): MobileNativeChatFork {
  let fork: MobileNativeChatFork | null = null
  function Probe(): null {
    fork = useMobileNativeChatFork({
      client: null,
      hostCapabilities: [AI_VAULT_TERMINAL_FORK_CUT_CAPABILITY],
      hostStatusPending: false,
      agent: 'claude',
      sessionId: 'session-1',
      messages,
      turnJournal: null,
      agentWorking: false,
      sessionForkSupport: undefined,
      createFork: async () => {},
      createNewChat: async () => {},
      terminal: true,
      showToast: () => {}
    })
    return null
  }
  act(() => {
    root = create(<Probe />)
  })
  return fork!
}

describe('a mobile chat fork in flight', () => {
  it('marks its own reply as forking and offers the same fork again once it ends', async () => {
    const fork = mountFork()
    let finish: () => void = () => {}
    const run = vi.fn(
      (_agent: unknown, _forkFrom: unknown, _retry: () => void) =>
        new Promise<void>((resolve) => {
          finish = resolve
        })
    )
    act(() => {
      expect(fork.forkWith(messages[3]!, run, 'recap')).toBe(true)
    })
    expect(fork.offerFor(messages[3]!)).toBe('forking')
    expect(fork.offerFor(messages[1]!)).toBe('disabled')
    await settle()
    await settle(() => finish())
    expect(fork.offerFor(messages[3]!)).toBe('available')

    act(() => run.mock.calls[0]![2]())
    await settle()
    expect(run).toHaveBeenCalledTimes(2)
    expect(run.mock.calls[1]![1]).toEqual({ sessionId: 'session-1', throughItemId: 'a2' })
    expect(fork.offerFor(messages[3]!)).toBe('forking')
    await settle(() => finish())
  })
})
