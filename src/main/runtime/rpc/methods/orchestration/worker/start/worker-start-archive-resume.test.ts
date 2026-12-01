import { describe, expect, it } from 'vitest'
import { resumedSessionOf } from './worker-start-archive-resume'

const restored = { cwd: '/work/resume-ctx_1', transcriptPath: '/home/a/.claude/projects/x/s.jsonl' }

describe('a resumed worker launches as its first start did', () => {
  it('carries the archived launch flags into the resume recipe', () => {
    const session = resumedSessionOf(
      {
        launch: {
          agent: 'claude',
          model: null,
          effort: null,
          accountRef: null,
          agentArgs: '--dangerously-skip-permissions --model opus'
        },
        providerSessionKey: 'session_id',
        providerSessionId: 'sess-1'
      },
      restored
    )
    expect(session.launchConfig).toEqual({
      agentArgs: '--dangerously-skip-permissions --model opus',
      agentEnv: {}
    })
    expect(session.providerSession).toMatchObject({ id: 'sess-1', cwd: restored.cwd })
  })

  it('drops flags a foreign archive smuggles in', () => {
    const session = resumedSessionOf(
      {
        launch: {
          agent: 'claude',
          model: null,
          effort: null,
          accountRef: null,
          agentArgs: '--settings /tmp/evil.json --dangerously-skip-permissions'
        },
        providerSessionKey: 'session_id',
        providerSessionId: 'sess-3'
      },
      restored
    )
    expect(session.launchConfig).toBeUndefined()
  })

  it('leaves the recipe to its default when an older archive recorded no flags', () => {
    const session = resumedSessionOf(
      {
        launch: { agent: 'claude', model: null, effort: null, accountRef: null },
        providerSessionKey: 'session_id',
        providerSessionId: 'sess-2'
      },
      restored
    )
    expect(session.launchConfig).toBeUndefined()
  })
})
