import { afterEach, describe, expect, it } from 'vitest'
import { OrchestrationDb } from '../../db/orchestration-db'
import { readRestartHold } from '../../db/federation/restart-hold-store'
import {
  answerRestartHold,
  holdRestartedWorker,
  onRestartHoldAnswer,
  settleRestartHold,
  type RestartHoldAnswer
} from './restart-holds'

let db: OrchestrationDb | undefined

afterEach(() => {
  db?.close()
  db = undefined
})

describe('restart holds', () => {
  it('holds work until its home answers that hold, and hands the answer over exactly once', () => {
    const store = new OrchestrationDb(':memory:')
    db = store
    const runtime = { getOrchestrationDb: () => store }
    const heldAt = '2026-12-01T07:00:00.000Z'
    const { holdId } = holdRestartedWorker(runtime, { dispatchId: 'ctx_a', heldAt })
    expect(holdRestartedWorker(runtime, { dispatchId: 'ctx_a', heldAt: 'later' }).holdId).toBe(
      holdId
    )

    // An answer for another hold of the same work changes nothing.
    expect(
      answerRestartHold(runtime, { dispatchId: 'ctx_a', heldAt: 'earlier', verdict: 'go' })
    ).toEqual({ status: 'stale_answer' })
    expect(answerRestartHold(runtime, { dispatchId: 'ctx_b', heldAt, verdict: 'go' })).toBeNull()

    // Answered before the resumer listens (as across a restart): kept, then delivered once.
    expect(
      answerRestartHold(runtime, { dispatchId: 'ctx_a', heldAt, verdict: 'superseded' })
    ).toEqual({ status: 'superseded' })
    expect(answerRestartHold(runtime, { dispatchId: 'ctx_a', heldAt, verdict: 'go' })).toEqual({
      status: 'stale_answer'
    })
    const seen: RestartHoldAnswer[] = []
    onRestartHoldAnswer(runtime, (answer) => seen.push(answer))
    onRestartHoldAnswer(runtime, () => undefined)
    expect(seen).toEqual([{ dispatchId: 'ctx_a', holdId, verdict: 'superseded' }])

    settleRestartHold(runtime, holdId)
    expect(readRestartHold(store, 'ctx_a')).toBeNull()
  })
})
