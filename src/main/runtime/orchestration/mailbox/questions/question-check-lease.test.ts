import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OrchestrationDb } from '../../db/orchestration-db'
import '../../db/contract-constants'
import '../../db/messages/mailbox-routing-page'
import '../../db/dispatch-row-writer'
import { noteQuestionEdge } from '../../db/messages/question-edges'
import { QuestionReconciler } from './question-reconciler'
import { QUESTION_CHECK_LEASE_MS } from './question-check-lease'

// A script coordinator: its terminal is closed (or never ran an agent), it reads mail with `check`.
const HANDLE = 'term_closed_script_coordinator'
const TAKER = `terminal:${HANDLE}`

describe('a question a script coordinator takes by checking mail', () => {
  let db: OrchestrationDb
  let reconciler: QuestionReconciler
  let stop: () => void
  let told: string[]

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], now: 1_000 })
    db = new OrchestrationDb(':memory:')
    told = []
    reconciler = new QuestionReconciler(db, {
      reads: {
        liveSession: (root) => root,
        chatRunning: async () => false,
        chatReceiving: () => null,
        chatHandingOver: () => false,
        terminal: () => null,
        terminalHandingOver: () => false,
        shellOpen: () => false,
        botDeleted: () => false
      },
      readable: () => true,
      notices: async () => (notice) => {
        told.push(notice.messageId)
        db.botRequestOutcomes.recordBotRequestOutcome(notice.messageId, 'unanswered')
        return 'told'
      },
      sessionParty: (sessionId) => `session:${sessionId}`,
      terminalParty: () => null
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

  function check(take?: () => string): string | undefined {
    noteQuestionEdge({ kind: 'checking', taker: TAKER, open: true })
    const id = take?.()
    noteQuestionEdge({ kind: 'checking', taker: TAKER, open: false })
    return id
  }

  function takeQuestion(): string {
    const admitted = db.botRequests.admitBotRequest({
      rootKey: 'a',
      fromBotId: 'ranger',
      toBotId: 'docs',
      purpose: 'question',
      depth: 1,
      record: '{}',
      message: { from: 'orca_session_id:asker', to: HANDLE, subject: 'q', type: 'question' }
    })
    const id = admitted.kind === 'sent' ? admitted.message.id : ''
    db.inbox.markAsRead([id], { kind: 'terminal', handle: HANDLE })
    return id
  }

  it('holds the question while the script keeps checking, and tells once its checks stop', async () => {
    const id = check(takeQuestion)
    await settle()
    expect(told).toEqual([])

    vi.advanceTimersByTime(QUESTION_CHECK_LEASE_MS - 1)
    check()
    await settle()
    vi.advanceTimersByTime(2)
    await settle()
    expect(told).toEqual([])

    vi.advanceTimersByTime(QUESTION_CHECK_LEASE_MS)
    await settle()
    expect(told).toEqual([id])
  })
})
