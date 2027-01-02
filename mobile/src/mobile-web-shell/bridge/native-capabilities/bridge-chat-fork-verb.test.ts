import { describe, expect, it, vi } from 'vitest'
import { readBridgeNativeVerbCall } from './bridge-native-verbs'
import {
  bridgeChatForkTargetForPage,
  callBridgeChatFork,
  chatForkHereTarget,
  chatForkParamsSchema,
  type BridgeChatForkParams,
  type BridgeChatForkResult
} from './bridge-chat-fork-verb'

const request = {
  worktreeId: 'wt-1',
  agent: 'claude',
  surface: 'chat',
  usageLimited: false,
  canCopy: true,
  canExport: true,
  canNewWorktree: true,
  canSubagent: false,
  capabilities: ['aiVault.chatFork.export'],
  preset: null,
  forkFrom: { sessionId: 'session-1', throughItemId: 'item-9' },
  recaps: { history: 'Recap of the whole chat', current: null }
}

function read(params: object, granted: readonly string[] = ['native.chat.act']) {
  return readBridgeNativeVerbCall({
    method: 'native.chat.act',
    granted,
    params: { action: 'fork', ...params }
  })
}

describe('the served page asking the app to fork its chat', () => {
  it('is served when the route grants it', () => {
    expect(read(request)).toEqual({
      ok: true,
      verb: 'native.chat.act',
      params: { action: 'fork', ...request }
    })
  })

  it('refuses a page that names the source host, an unknown agent, or an oversized recap', () => {
    // The shell forks from the host it serves the page for, never one the page names.
    expect(read({ ...request, hostId: 'other-host' })).toMatchObject({ refusal: 'invalid-params' })
    expect(read({ ...request, agent: 'not-an-agent' })).toMatchObject({
      refusal: 'invalid-params'
    })
    expect(
      read({ ...request, recaps: { history: 'x'.repeat(64_001), current: null } })
    ).toMatchObject({ refusal: 'invalid-params' })
  })

  it('is refused on a route that was not granted it', () => {
    expect(read(request, [])).toMatchObject({ ok: false, refusal: 'ungranted' })
  })
})

describe('pages and apps a release apart', () => {
  // What a D72 app takes and a D72 page reads: no label in, no name or base out.
  const olderParams = chatForkParamsSchema.omit({ label: true })
  const olderTarget = chatForkHereTarget.omit({ name: true, base: true })
  const target = {
    hostId: 'host-a',
    hostLabel: 'Desk A',
    workspace: { kind: 'new' as const },
    agent: 'claude' as const,
    runAs: 'open' as const,
    path: 'same' as const,
    openAs: 'chat' as const,
    recapScope: 'history' as const,
    name: 'Plan (Fork)',
    base: 'current' as const
  }

  it('a newer page reaches an older app by asking again without its label', async () => {
    const olderApp = vi.fn(async (params: BridgeChatForkParams): Promise<BridgeChatForkResult> => {
      if (!olderParams.safeParse(params).success) {
        throw Object.assign(new Error('refused'), { reason: 'native_verb_params' })
      }
      return { outcome: 'cancelled' }
    })
    await expect(
      callBridgeChatFork(
        olderApp,
        chatForkParamsSchema.parse({ ...request, label: 'Plan' }),
        'older app notice'
      )
    ).resolves.toEqual({ outcome: 'cancelled' })
    expect(olderApp).toHaveBeenCalledTimes(2)
    expect(olderApp.mock.calls[1]?.[0]).not.toHaveProperty('label')
  })

  it('a newer app answers an older page only what it reads', () => {
    const older = chatForkParamsSchema.parse(request)
    expect(olderTarget.safeParse(bridgeChatForkTargetForPage(older, target)).success).toBe(true)
    const newer = chatForkParamsSchema.parse({ ...request, label: 'Plan' })
    expect(bridgeChatForkTargetForPage(newer, target)).toEqual(target)
  })
})
