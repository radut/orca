import { afterEach, expect, it, vi } from 'vitest'
import type { AgentWaitResult } from '../../../shared/agent-conversations/agent-conversation-contracts'
import { eventually } from '../../native-chat/agent-session-wire/host/testing/structured-agent-session-queued-message-rig-provider.test-fixture'
import { AGENT_WAIT_LONG_POLL_CAP, LONG_POLL_CAP } from '../rpc/server/runtime-rpc-long-poll'
import { MAX_RUNTIME_RPC_CONNECTIONS } from '../rpc/transports/unix-socket-transport'
import {
  cleanupSendWaitTest,
  receiptOf,
  REQUEST_A,
  resultOf,
  start,
  writeTurn
} from './agent-conversation-send-wait.test-fixture'

afterEach(cleanupSendWaitTest)

it('preserves local short-RPC connection headroom and aborts queued receipt reads on disconnect or deadline', async () => {
  // Both long-poll pools combined must leave at least 16 connections for short RPCs.
  expect(
    MAX_RUNTIME_RPC_CONNECTIONS - (LONG_POLL_CAP + AGENT_WAIT_LONG_POLL_CAP)
  ).toBeGreaterThanOrEqual(16)

  const { send, dispatch, rig: current } = await start()
  receiptOf(await send(REQUEST_A, 'queued receipt abort'))

  let receiptSignal: AbortSignal | undefined
  vi.spyOn(current.store, 'readCommandReceipt').mockImplementationOnce(
    (_scope, _opId, options) =>
      new Promise((_resolve, reject) => {
        receiptSignal = options?.signal
        options?.signal?.addEventListener(
          'abort',
          () => reject(new DOMException('Aborted', 'AbortError')),
          { once: true }
        )
      })
  )

  const controller = new AbortController()
  const waiting = dispatch(
    'agent.wait',
    { requestId: REQUEST_A, timeoutMs: 60_000 },
    {},
    { signal: controller.signal }
  )
  await vi.waitFor(() => expect(receiptSignal).toBeDefined())
  controller.abort()
  expect(receiptSignal?.aborted).toBe(true)
  expect(resultOf<AgentWaitResult>(await waiting)).toMatchObject({
    status: 'unproven',
    reason: 'unread'
  })
})

it('returns within the deadline under reader contention and propagates abort into host.currentWork', async () => {
  const { send, dispatch, rig: current } = await start()
  const sent = receiptOf(await send(REQUEST_A, 'contended running turn'))
  await eventually(async () =>
    expect((await current.submission(sent.chat.operationId))?.handedOverAt).toBeDefined()
  )
  await current.settleAccepted(sent.chat.operationId, 'contended-turn')
  await writeTurn(current, sent.chat.operationId, 'contended-turn', 'running')
  // A cold receipt read spawns a reader worker and can outlast the 120ms deadline before any verdict is read.
  await current.store.readCommandReceipt({ kind: 'global' }, sent.chat.operationId)

  // Case 1: Once the initial running verdict is read, block any subsequent read; deadline must still return promptly.
  // The clock stands still until that first read is done, so a slow runner can't spend the deadline on it.
  const realReads = current.host.journalReads
  const realWork = current.host.currentWork
  let readCalls = 0
  const firstVerdictRead = Promise.withResolvers<void>()
  const readsSpy = vi.spyOn(current.host, 'journalReads').mockImplementation(async (id) => {
    readCalls += 1
    if (readCalls === 1) {
      return realReads(id)
    }
    return new Promise(() => {})
  })
  // A running turn's verdict ends by asking currentWork whether the agent waits on the person.
  const workSpy = vi.spyOn(current.host, 'currentWork').mockImplementation(async (id, options) => {
    const work = await realWork(id, options)
    firstVerdictRead.resolve()
    return work
  })
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
  const waiting = dispatch('agent.wait', { requestId: REQUEST_A, timeoutMs: 120 })
  await firstVerdictRead.promise
  await new Promise((resolve) => setImmediate(resolve))
  await vi.advanceTimersByTimeAsync(120)
  const timedOut = resultOf<AgentWaitResult>(await waiting)
  vi.useRealTimers()
  expect(timedOut).toMatchObject({ status: 'timed_out', stage: 'turn_running' })
  expect(readCalls).toBe(1)
  readsSpy.mockRestore()
  workSpy.mockRestore()

  // Case 2: Aborting a wait while host.currentWork is in flight propagates AbortSignal and withdraws it.
  let workSignal: AbortSignal | undefined
  vi.spyOn(current.host, 'currentWork').mockImplementationOnce(
    (_id, options) =>
      new Promise((_resolve, reject) => {
        workSignal = options?.signal
        options?.signal?.addEventListener(
          'abort',
          () => reject(new DOMException('Aborted', 'AbortError')),
          { once: true }
        )
      })
  )
  const controller = new AbortController()
  const aborted = dispatch(
    'agent.wait',
    { requestId: REQUEST_A, timeoutMs: 60_000 },
    {},
    { signal: controller.signal }
  )
  await vi.waitFor(() => expect(workSignal).toBeDefined())
  controller.abort()
  expect(workSignal?.aborted).toBe(true)
  expect(resultOf<AgentWaitResult>(await aborted)).toMatchObject({
    status: 'unproven',
    reason: 'unread'
  })
})
