import { describe, expect, it } from 'vitest'
import { AGENT_STATUS_STALE_AFTER_MS } from '../../../shared/agent-status/contracts/agent-status-freshness'
import type { AgentStatusIpcPayload } from '../../../shared/agent-status/contracts/agent-status-ipc-payload'
import type { ConnectorAccessRequest } from '../../../shared/connector-bot-access-contract'
import type { BotItemRecord } from '../../bots/items/bot-items-schema'
import { listNeedsYouOnHost, type NeedsYouHostSource } from './needs-you-host-list'

const NOW = 1_700_000_000_000

function agent(
  paneKey: string,
  overrides: Partial<AgentStatusIpcPayload> = {}
): AgentStatusIpcPayload {
  return {
    paneKey,
    worktreeId: 'acme-web',
    state: 'waiting',
    prompt: 'Deploy acme-web?',
    connectionId: null,
    receivedAt: NOW - 5_000,
    stateStartedAt: NOW - 5_000,
    ...overrides
  }
}

function item(uid: string, snoozedUntil: number | null): BotItemRecord {
  return {
    uid,
    number: 1,
    ownerBotId: 'ci-pool',
    assigneeKind: null,
    reassignEvent: null,
    chatId: 'chat-1',
    source: { kind: 'chat', title: null },
    madeBy: null,
    actsForAccounts: null,
    title: 'Review ci-pool',
    description: null,
    doneMeans: null,
    status: 'needs_you',
    questionEvent: null,
    waitEvent: null,
    closeNote: null,
    snoozedUntil,
    version: 1,
    lastEventId: 1,
    lastActivityAt: NOW - 60_000,
    createdAt: NOW - 60_000,
    updatedAt: NOW - 60_000,
    closedAt: null
  }
}

function request(requestId: string, expiresAt: number): ConnectorAccessRequest {
  return {
    requestId,
    botId: 'ci-pool',
    source: 'slack',
    workspaceId: 'acme-web',
    workspaceName: 'acme-web',
    requester: { id: 'u-1', name: 'build-box-1 owner', handle: 'builder', detail: '' },
    createdAt: NOW - 1_000,
    expiresAt
  }
}

describe('listNeedsYouOnHost', () => {
  it('lists fresh waiting agents, visible Needs you items and live access requests only', async () => {
    const source: NeedsYouHostSource = {
      getAgentStatusSnapshotFn: () => [
        agent('tab-a:leaf-1'),
        agent('tab-b:leaf-1', { state: 'blocked', connectionId: 'ssh-build-box-1' }),
        agent('tab-c:leaf-1', { state: 'done' }),
        agent('tab-d:leaf-1', { receivedAt: NOW - AGENT_STATUS_STALE_AFTER_MS - 1 })
      ],
      bots: {
        enabled: () => true,
        list: () => [{ id: 'ci-pool', name: 'ci-pool', folderWorkspaceId: 'ci-pool-home' }]
      },
      botItems: {
        existingStore: async () => ({
          list: async () => ({
            items: [item('open', null), item('snoozed', NOW + 60_000), item('woke', NOW - 1)]
          })
        })
      },
      botAccessWatch: {
        list: async () => ({
          ok: true,
          value: [request('live', NOW + 60_000), request('expired', NOW - 1)]
        })
      }
    }
    const keys = (await listNeedsYouOnHost(source, NOW)).map((entry) => entry.key).sort()
    expect(keys).toEqual([
      'access:live',
      'agent:tab-a:leaf-1',
      'agent:tab-b:leaf-1',
      'item:open',
      'item:woke'
    ])
  })
})
