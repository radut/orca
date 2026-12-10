import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OrchestrationDb } from '../../db/orchestration-db'
import '../../db/contract-constants'
import '../../db/messages/mailbox-routing-page'
import '../../db/dispatch-row-writer'
import { noteQuestionEdge } from '../../db/messages/question-edges'
import { QUESTION_CHECK_LEASE_MS, QuestionReconciler } from './question-reconciler'

// A script coordinator: its terminal is closed (or never ran an agent), it reads mail with `check`.
const HANDLE = 'term_closed_script_coordinator'
const TAKER = `terminal:${HANDLE}`

describe('a question a script coordinator takes by checking mail', () => {
  let db: OrchestrationDb
  let reconciler: QuestionReconciler
  let stop: () => void
  let now: number
  let told: string[]

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    db = new OrchestrationDb(':memory:')
    now = 0
    told = []
    reconciler = new QuestionReconciler(db, {
      reads: {
        liveSession: (root) => root,
        chatRunning: async () => false,
        chatReceiving: () => null,
        chatHandingOver: () => false,
        terminal: () => null,
        terminalHandingOver: () => false,
        shellOpen: () => false
      },
      notices: async () => (notice) => {
        told.push(notice.messageId)
        db.recordBotRequestOutcome(notice.messageId, 'unanswered')
        return 'told'
      },
      sessionParty: (sessionId) => `session:${sessionId}`,
      terminalParty: () => null,
      now: () => now
    })
    stop = reconciler.start()
  })
  afterEach(() => {
    stop()
    db.close()
    vi.useRealTimers()
  })

  async function settle(): Promise<void> {
    for (let i = 0; i < 3; i++) {
      await new Promise<void>((resolve) => queueMicrotask(resolve))
      await reconciler.settled()
    }
  }

  function check(at: number, take?: () => string): string | undefined {
    now = at
    noteQuestionEdge({ kind: 'checking', taker: TAKER, open: true })
    const id = take?.()
    noteQuestionEdge({ kind: 'checking', taker: TAKER, open: false })
    return id
  }

  function takeQuestion(): string {
    const admitted = db.admitBotRequest({
      rootKey: 'a',
      fromBotId: 'ranger',
      toBotId: 'docs',
      purpose: 'question',
      depth: 1,
      record: '{}',
      message: { from: 'orca_session_id:asker', to: HANDLE, subject: 'q', type: 'question' }
    })
    const id = admitted.kind === 'sent' ? admitted.message.id : ''
    db.markAsRead([id], { kind: 'terminal', handle: HANDLE })
    return id
  }

  it('holds the question while the script keeps checking, and tells once its checks stop', async () => {
    const id = check(1_000, takeQuestion)
    await settle()
    expect(told).toEqual([])

    check(1_000 + QUESTION_CHECK_LEASE_MS - 1)
    await settle()
    now = 1_000 + QUESTION_CHECK_LEASE_MS + 1
    vi.advanceTimersByTime(QUESTION_CHECK_LEASE_MS + 1)
    await settle()
    expect(told).toEqual([])

    now = 1_000 + 2 * QUESTION_CHECK_LEASE_MS
    vi.advanceTimersByTime(QUESTION_CHECK_LEASE_MS)
    await settle()
    expect(told).toEqual([id])
  })
})
