import { describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  loading: vi.fn(() => 'fork-toast'),
  error: vi.fn(),
  dismiss: vi.fn(),
  launch: vi.fn()
}))

vi.mock('sonner', () => ({
  toast: { loading: mocks.loading, error: mocks.error, dismiss: mocks.dismiss }
}))
vi.mock('@/store', () => ({ useAppStore: { getState: () => ({ groupsByWorktree: {} }) } }))
vi.mock('@/lib/agent-session/launch/structured-agent-session-launch', () => ({
  startStructuredAgentLaunch: mocks.launch
}))

import { launchNativeChatFork } from './native-chat-fork-launch'

function launchSettling(result: Promise<unknown>) {
  return {
    launchResult: result,
    sessionId: 'fork-1',
    executionHostId: 'local',
    isVisibilityUnknown: () => false
  }
}

const request = {
  agent: 'claude' as const,
  worktreeId: 'wt-1',
  target: { kind: 'local' as const },
  forkFrom: { sessionId: 'source-1', throughItemId: 'item-1' },
  surfaceAddress: { worktreeId: 'wt-1', precedingTabIds: [] }
}

describe('a desktop chat fork', () => {
  it('shows it is forking at once, clears that once the fork opens, and turns a failure into Retry', async () => {
    mocks.launch.mockReturnValue(launchSettling(Promise.resolve()))
    const opened = await launchNativeChatFork({ ...request, retry: vi.fn() })
    expect(opened.chat?.sessionId).toBe('fork-1')
    expect(mocks.loading).toHaveBeenCalled()
    expect(mocks.dismiss).toHaveBeenCalledWith('fork-toast')
    expect(mocks.error).not.toHaveBeenCalled()

    vi.clearAllMocks()
    const retry = vi.fn()
    mocks.launch.mockReturnValue(launchSettling(Promise.reject(new Error('copy failed'))))
    await launchNativeChatFork({ ...request, retry })
    expect(mocks.loading).toHaveBeenCalled()
    expect(mocks.dismiss).not.toHaveBeenCalled()
    const [, options] = mocks.error.mock.calls[0]!
    expect(options.id).toBe('fork-toast')
    options.action.onClick()
    expect(retry).toHaveBeenCalled()
  })
})
