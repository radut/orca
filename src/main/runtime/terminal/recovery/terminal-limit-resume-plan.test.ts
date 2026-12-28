import { describe, expect, it } from 'vitest'
import type { AgentStatusIpcPayload } from '../../../../shared/agent-status/contracts/agent-status-ipc-payload'
import { terminalLimitResumePlan } from './terminal-limit-resume-plan'

const NOW = Date.UTC(2026, 11, 8, 18, 0, 0)
const OWN_RESET = Date.UTC(2026, 11, 8, 20, 0, 0)
// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the plan reads only stateStartedAt
const row = { stateStartedAt: NOW - 1000 } as AgentStatusIpcPayload

function plan(other: { at: number; accountId: string } | undefined) {
  return terminalLimitResumePlan(
    {
      now: () => NOW,
      resumes: {
        // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: planning schedules nothing
        schedule: () => ({}) as never,
        continuesAfterLimit: () => true,
        earliestOtherReset: () => other,
        accountLabel: (_provider, id) =>
          id === 'acc-b' ? 'ci-pool' : id === 'acc-a' ? 'build-box-1' : undefined,
        sendContinue: async () => true
      }
    },
    'acme-web:1',
    row,
    { provider: 'claude', label: 'Claude' },
    { resetsAt: OWN_RESET },
    'acc-a'
  )
}

describe('terminalLimitResumePlan', () => {
  it('resumes at the earliest reset across accounts, on the account that resets', () => {
    const base = {
      paneKey: 'acme-web:1',
      provider: 'claude',
      agentLabel: 'Claude',
      stoppedAt: NOW - 1000
    }
    expect(plan({ at: Date.UTC(2026, 11, 8, 19, 0, 0), accountId: 'acc-b' })).toEqual({
      ...base,
      resumeAt: Date.UTC(2026, 11, 8, 19, 0, 0),
      accountId: 'acc-b',
      accountLabel: 'ci-pool',
      onOwnAccount: false
    })
    expect(plan({ at: Date.UTC(2026, 11, 8, 21, 0, 0), accountId: 'acc-b' })).toEqual({
      ...base,
      resumeAt: OWN_RESET,
      accountId: 'acc-a',
      accountLabel: 'build-box-1',
      onOwnAccount: true
    })
    expect(plan(undefined)).toMatchObject({ resumeAt: OWN_RESET, onOwnAccount: true })
  })
})
