import { describe, expect, it } from 'vitest'
import { isAgentStatusFresh } from '../../../../shared/agent-status/contracts/agent-status-freshness'
import { collectIdentifiedTerminalAgentSources } from './runtime-worktree-identified-agent-sources'

const NOW = 1_800_000_000_000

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
      ptys: [pty('quiet-claude', 'claude'), pty('shell', null), pty('reported', 'claude')],
      admitted: new Map([
        [
          'tab-reported:leaf-reported',
          {
            paneKey: 'tab-reported:leaf-reported',
            ptyId: 'reported',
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
        ]
      ]),
      paneKeyOf: (record) => record.paneKey,
      titleOf: () => null,
      handleOf: () => undefined,
      now: NOW
    })

    expect(sources.map((source) => [source.paneKey, source.agentType, source.hasLivePty])).toEqual([
      ['tab-quiet-claude:leaf-quiet-claude', 'claude', true]
    ])
    expect(isAgentStatusFresh(sources[0], NOW)).toBe(false)
  })
})
