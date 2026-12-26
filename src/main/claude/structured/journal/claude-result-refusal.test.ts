import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  errorRows,
  openStopJournal
} from '../../../native-chat/agent-session-journal/stops/journal-stop-writer.test-fixture'
import { createClaudeJournalTranslator } from './claude-structured-journal-translation'

// Only Claude's typed refusal stop journals the declined notice; the reply's words never do.
const NOW = 1_800_000_000_000
let journal: ReturnType<typeof openStopJournal>
beforeEach(() => {
  vi.useFakeTimers()
  journal = openStopJournal()
})
afterEach(() => {
  journal.close()
  vi.useRealTimers()
})

function endTurn(result: Record<string, unknown>): void {
  const translator = createClaudeJournalTranslator({ sink: journal.sink })
  const send = (message: Record<string, unknown>, observedAt: number, startsTurn?: true) => {
    vi.setSystemTime(observedAt)
    translator.handle({
      type: 'message',
      sessionId: 'chat-1',
      observedAt,
      message: { session_id: 'claude-session-1', parent_tool_use_id: null, ...message },
      ...(startsTurn ? { startsTurn } : {})
    })
  }
  send(
    {
      type: 'user',
      uuid: 'prompt-1',
      message: { role: 'user', content: [{ type: 'text', text: 'write the report' }] }
    },
    NOW,
    true
  )
  send(
    { type: 'result', subtype: 'success', is_error: false, num_turns: 1, ...result },
    NOW + 1_000
  )
}

it('journals the declined notice for a refusal stop and nothing for a reply that only says no', () => {
  endTurn({ stop_reason: 'refusal', result: '' })
  expect(errorRows(journal.items()).map((item) => item.body)).toMatchObject([
    { kind: 'status', tone: 'error', failure: { kind: 'providerSafetyStopped' } }
  ])
  journal.close()
  journal = openStopJournal()
  endTurn({ stop_reason: 'end_turn', result: "I can't help with that request." })
  expect(errorRows(journal.items())).toEqual([])
})
