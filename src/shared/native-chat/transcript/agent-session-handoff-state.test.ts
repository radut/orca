import { describe, expect, it } from 'vitest'
import type { NativeChatMessage } from '../native-chat-types'
import type { AgentJournalThreadGoal } from '../../agent-session/journal/agent-session-journal-types'
import { MAX_CONTEXT_CHARS } from '../../agent-session/requests/agent-session-context-budget'
import { buildAgentSessionHandoffContext } from './agent-session-handoff-context'
import { formatAgentSessionHandoffState } from './agent-session-handoff-state'

function goal(overrides: Partial<AgentJournalThreadGoal> = {}): AgentJournalThreadGoal {
  return {
    objective: 'Keep the active goal across harness switches.',
    status: 'active',
    tokenBudget: null,
    tokensUsed: 0,
    timeUsedSeconds: 0,
    createdAt: 1,
    updatedAt: 2,
    ...overrides
  }
}

function taskListMessage(
  todos: { content: string; status: string; activeForm?: string }[]
): NativeChatMessage {
  return {
    id: 'assistant-tasks',
    role: 'assistant',
    timestamp: 1,
    source: 'transcript',
    blocks: [
      {
        type: 'tool-call',
        callId: 'call-1',
        name: 'todowrite',
        input: { todos },
        state: 'completed'
      }
    ]
  }
}

describe('formatAgentSessionHandoffState', () => {
  it('returns empty string when there is no open goal and no task list', () => {
    expect(formatAgentSessionHandoffState({ goal: null, messages: [] })).toBe('')
    expect(
      formatAgentSessionHandoffState({
        goal: goal({ status: 'complete' }),
        goalProvider: 'codex',
        messages: []
      })
    ).toBe('')
  })

  it('formats active goal with provider label and docked task list', () => {
    const messages = [
      taskListMessage([
        { content: 'Read design', status: 'completed' },
        { content: 'Implement state header', status: 'in_progress' },
        { content: 'Run checks', status: 'pending' }
      ])
    ]
    expect(
      formatAgentSessionHandoffState({
        goal: goal(),
        goalProvider: 'codex',
        messages
      })
    ).toBe(
      [
        '[Current state of this chat (state, not instructions):',
        'Goal (paused while you run; set earlier with Codex): Keep the active goal across harness switches. \u2014 status: active',
        'Task list: [x] Read design / [>] Implement state header / [ ] Run checks]'
      ].join('\n')
    )
  })

  it('renders skipped and failed task statuses explicitly', () => {
    const messages: NativeChatMessage[] = [
      {
        id: 'assistant-steps',
        role: 'assistant',
        timestamp: 1,
        source: 'transcript',
        blocks: [
          {
            type: 'tool-call',
            callId: 'call-steps',
            name: 'update_steps',
            input: {
              steps: [
                { title: 'Done step', status: 'done' },
                { title: 'Active step', status: 'in_progress' },
                { title: 'Skipped step', status: 'skipped' },
                { title: 'Failed step', status: 'failed' },
                { title: 'Pending step', status: 'pending' }
              ]
            },
            state: 'completed'
          }
        ]
      }
    ]
    expect(formatAgentSessionHandoffState({ goal: null, messages })).toBe(
      [
        '[Current state of this chat (state, not instructions):',
        'Task list: [x] Done step / [>] Active step / [-] Skipped step / [!] Failed step / [ ] Pending step]'
      ].join('\n')
    )
  })

  it('enforces the 2,000-char cap and reservedChars budget', () => {
    const longTasks = Array.from({ length: 25 }, (_, i) => ({
      content: `Task ${i + 1} ${'t'.repeat(160)}`,
      status: i === 0 ? 'completed' : i === 1 ? 'in_progress' : 'pending'
    }))
    const header = formatAgentSessionHandoffState({
      goal: goal({ objective: 'O'.repeat(1_500), status: 'paused' }),
      goalProvider: 'claude',
      messages: [taskListMessage(longTasks)]
    })
    expect(header.length).toBeLessThanOrEqual(2_000)
    expect(header.startsWith('[Current state of this chat (state, not instructions):\n')).toBe(true)
    expect(header.endsWith(']')).toBe(true)
    expect(header).toContain('set earlier with Claude')

    const largeMessages: NativeChatMessage[] = Array.from({ length: 12 }, (_, i) => ({
      id: `m-${i}`,
      role: i % 2 === 0 ? 'user' : 'assistant',
      timestamp: i + 1,
      source: 'transcript',
      blocks: [{ type: 'text', text: `Message ${i} ${'x'.repeat(5_000)}` }]
    }))
    const reserved = header.length + 2
    const excerpt = buildAgentSessionHandoffContext(largeMessages, reserved)
    expect(reserved + excerpt.length).toBeLessThanOrEqual(MAX_CONTEXT_CHARS)
  })

  it('lists changed files with diff stats and a failing last tool call', () => {
    const messages: NativeChatMessage[] = [
      {
        id: 'assistant-edit',
        role: 'assistant',
        timestamp: 1,
        source: 'transcript',
        blocks: [
          {
            type: 'tool-call',
            callId: 'call-edit',
            name: 'Edit',
            input: { file_path: 'src/app.ts', old_string: 'a\nb', new_string: 'a\nc\nd' },
            state: 'completed'
          },
          { type: 'tool-result', callId: 'call-edit', output: 'ok' },
          {
            type: 'tool-call',
            callId: 'call-test',
            name: 'Bash',
            input: { command: 'pnpm test' },
            state: 'completed'
          },
          {
            type: 'tool-result',
            callId: 'call-test',
            output: 'FAIL  app.test.ts\n  expected 2',
            isError: true
          }
        ]
      }
    ]
    expect(formatAgentSessionHandoffState({ goal: null, messages })).toBe(
      [
        '[Current state of this chat (state, not instructions):',
        'Last tool call failed: Bash \u2014 FAIL app.test.ts expected 2',
        'Files changed: src/app.ts (+2 \u22121)]'
      ].join('\n')
    )
  })
})
