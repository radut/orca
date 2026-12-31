import { describe, expect, it } from 'vitest'
import { isAgentStatusFresh } from '../../../../shared/agent-status/contracts/agent-status-freshness'
import { collectIdentifiedTerminalAgentSources } from './runtime-worktree-identified-agent-sources'

const NOW = 1_800_000_000_000

function admittedRow(
  paneKey: string,
  extra: { ptyId?: string; terminalHandle?: string; tabId?: string }
) {
  return {
    paneKey,
    ...extra,
    status: {
      paneKey,
      connectionId: null,
      state: 'done' as const,
      prompt: '',
      receivedAt: NOW,
      stateStartedAt: NOW
    },
    connectionId: null,
    state: 'done' as const,
    agentType: 'claude',
    prompt: '',
    lastAssistantMessage: null,
    toolName: null,
    toolInput: null,
    interrupted: false,
    stateStartedAt: NOW,
    updatedAt: NOW
  }
}

function pty(ptyId: string, foregroundAgent: 'claude' | null) {
  return {
    ptyId,
    worktreeId: 'wt',
    connectionId: null,
    connected: true,
    launchAgent: null,
    launchCommandAgent: null,
    foregroundAgent,
    lastOutputAt: NOW - 1000,
    launchEvidence: undefined,
    paneKey: `tab-${ptyId}:leaf-${ptyId}`
  }
}

describe('collectIdentifiedTerminalAgentSources', () => {
  it('lists a live agent terminal that never reported a status, as stale, once', () => {
    const sources = collectIdentifiedTerminalAgentSources({
      ptys: [
        pty('quiet-claude', 'claude'),
        pty('shell', null),
        pty('reported', 'claude'),
        pty('by-handle', 'claude'),
        {
          ...pty('by-tab', 'claude'),
          paneKey: 'tab-by-tab:11111111-1111-4111-8111-111111111111'
        }
      ],
      admitted: new Map(
        [
          admittedRow('tab-reported:leaf-reported', { ptyId: 'reported' }),
          admittedRow('hook:by-handle', { terminalHandle: 'term_by-handle' }),
          admittedRow('hook:by-tab', { tabId: 'tab-by-tab' })
        ].map((row) => [row.paneKey, row] as const)
      ),
      paneKeyOf: (record) => record.paneKey,
      titleOf: () => null,
      handleOf: (ptyId) => `term_${ptyId}`,
      now: NOW
    })

    expect(sources.map((source) => [source.paneKey, source.agentType, source.hasLivePty])).toEqual([
      ['tab-quiet-claude:leaf-quiet-claude', 'claude', true]
    ])
    // At its prompt: consumers that read state alone must not count it busy.
    expect(sources[0].state).toBe('done')
    expect(isAgentStatusFresh(sources[0], NOW)).toBe(false)
  })
})
