import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { vi } from 'vitest'
import { ORCHESTRATION_REPLAY_ONLY_CONTRACT_VERSION } from '../../../shared/orchestration/orchestration-runtime-capabilities'
import { AGENT_JOURNAL_THREAD_SCOPE } from '../../../shared/agent-session/journal/agent-session-journal-types'
import type { AgentJournalTurnLifecycleState } from '../../../shared/agent-session/journal/agent-session-journal-types'
import type { AgentJournalTurnOutcome } from '../../../shared/agent-status/lifecycle/agent-turn-outcome'
import { agentJournalSubmissionKey } from '../../../shared/agent-session/journal/agent-session-journal-item-key'
import { testOrcaSessionId } from '../../../shared/agent-session/identity/orca-session-address-test-fixture'
import type {
  AgentSendReceipt,
  AgentSendResult,
  AgentWaitResult
} from '../../../shared/agent-conversations/agent-conversation-contracts'
import { setStructuredAgentSessionHost } from '../../native-chat/agent-session-wire/host/structured-agent-session-registry'
import {
  createQueuedMessageTestRig,
  type QueuedMessageTestRig
} from '../../native-chat/agent-session-wire/host/testing/structured-agent-session-queued-message-rig.test-fixture'
import { eventually } from '../../native-chat/agent-session-wire/host/testing/structured-agent-session-queued-message-rig-provider.test-fixture'
import {
  HOST_TEST_NOW,
  HOST_TEST_THREAD
} from '../../native-chat/agent-session-wire/host/testing/structured-agent-session-host-test-data.test-fixture'
import { readTestHostJournal } from '../../native-chat/agent-session-journal/journal-observation.test-support'
import { createOrchestrationRpcHarness } from '../rpc/methods/orchestration/rpc-test-harness'
import { RpcDispatcher } from '../rpc/dispatcher'
import type { RpcResponse } from '../rpc/core'
import type { RpcDispatchStreamingOptions } from '../rpc/dispatch/dispatcher-stream-options'
import { AGENT_CONVERSATION_METHODS } from '../rpc/methods/agent-conversations/agent-conversation-methods'

export const CHAT = testOrcaSessionId('6f1c2d3e-4a5b-4c6d-8e7f-9a0b1c2d3e4f')
export const ADDRESS = `orca_session_id:${CHAT}`
const h = createOrchestrationRpcHarness()
let rig: QueuedMessageTestRig | undefined
let directory: string | undefined

/** Register with afterEach in every file that calls start(). */
export async function cleanupSendWaitTest(): Promise<void> {
  vi.useRealTimers()
  setStructuredAgentSessionHost(null)
  await rig?.dispose()
  rig = undefined
  h.cleanup()
  if (directory) {
    rmSync(directory, { recursive: true, force: true })
    directory = undefined
  }
  vi.restoreAllMocks()
}

export async function start() {
  directory = mkdtempSync(join(tmpdir(), 'orca-agent-send-'))
  const current = await createQueuedMessageTestRig({ sessionId: CHAT })
  rig = current
  setStructuredAgentSessionHost(current.host)
  const state = h.setup(false, null, join(directory, 'orchestration.sqlite'))
  vi.spyOn(state.runtime.bots, 'list').mockReturnValue([])
  vi.spyOn(state.runtime, 'ensureStructuredAgentSessionHost').mockResolvedValue(undefined)
  let dispatcher = new RpcDispatcher({
    runtime: state.runtime,
    methods: AGENT_CONVERSATION_METHODS
  })
  let rpc = 0
  const dispatch = (
    method: string,
    params: unknown,
    extra: Record<string, unknown> = {},
    options?: RpcDispatchStreamingOptions
  ) =>
    dispatcher.dispatch(
      { id: `rpc-${++rpc}`, authToken: 'test-token', method, params, ...extra },
      options
    )
  const send = (requestId: string, text: string, options: { now?: true; replayOnly?: true } = {}) =>
    dispatch(
      'agent.send',
      { id: ADDRESS, text, ...(options.now ? { now: true } : {}) },
      {
        orchestrationRequestId: requestId,
        ...(options.replayOnly
          ? { orchestrationContractVersion: ORCHESTRATION_REPLAY_ONLY_CONTRACT_VERSION }
          : {})
      }
    )
  const agentWait = async (requestId: string, timeoutMs = 500): Promise<AgentWaitResult> =>
    resultOf<AgentWaitResult>(await dispatch('agent.wait', { requestId, timeoutMs }))
  /** Orca quits and starts again over the same orchestration database and chat records. */
  const restart = async (): Promise<void> => {
    await current.quitRestartHostProcess()
    setStructuredAgentSessionHost(current.host)
    h.reopenDatabase()
    dispatcher = new RpcDispatcher({ runtime: state.runtime, methods: AGENT_CONVERSATION_METHODS })
  }
  return { ...state, rig: current, dispatch, send, agentWait, restart }
}

export function resultOf<T>(response: RpcResponse): T {
  if (!response.ok) {
    throw new Error(`${response.error.code}: ${response.error.message}`)
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: each call names the method whose result type it reads
  return response.result as T
}

export function receiptOf(response: RpcResponse): AgentSendReceipt {
  const result = resultOf<AgentSendResult>(response)
  if (result.status !== 'accepted') {
    throw new Error(`send refused: ${result.message}`)
  }
  return result.receipt
}

/** Writes the provider's record of one turn, as its lifecycle stream does. */
export async function writeTurn(
  current: QueuedMessageTestRig,
  clientMessageId: string,
  turnId: string,
  state: AgentJournalTurnLifecycleState,
  outcome?: AgentJournalTurnOutcome
): Promise<void> {
  current.providerEvents().appendLifecycleBatch!(
    `${turnId}:${state}:${outcome ?? 'none'}`,
    [
      {
        kind: 'item',
        identity: { provider: 'codex', threadId: HOST_TEST_THREAD, turnId, ordinal: 0 },
        body: {
          kind: 'turn',
          turnId,
          userItemId: agentJournalSubmissionKey(clientMessageId),
          state,
          startedAt: HOST_TEST_NOW,
          ...(state === 'running' ? {} : { completedAt: HOST_TEST_NOW + 1 }),
          ...(outcome ? { outcome } : {})
        },
        turnScope: AGENT_JOURNAL_THREAD_SCOPE
      }
    ],
    { lifecycle: true }
  )
  await current.host.flushStreamedEvents(CHAT)
}

/** A person's turn the chat is running, so the next sends queue behind it. */
export async function liveTurn(current: QueuedMessageTestRig, turnId: string): Promise<string> {
  const id = await current.workingSend()
  await current.settleAccepted(id, turnId)
  await writeTurn(current, id, turnId, 'running')
  return id
}

/** The submission the chat handed the card over as, once it has. */
export async function handoffOf(current: QueuedMessageTestRig, draftId: string): Promise<string> {
  let id = ''
  await eventually(async () => {
    id = await current.handoffId(draftId)
  })
  return id
}

/** Every input the chat holds for one operation: its submissions, handoffs and card. */
export async function inputsFor(
  current: QueuedMessageTestRig,
  operationId: string
): Promise<number> {
  const journal = await readTestHostJournal(current.host, CHAT)
  const cards = await current.drafts()
  return (
    journal.submissions.filter(
      (entry) => entry.clientMessageId === operationId || entry.queuedMessageId === operationId
    ).length + cards.filter((card) => card.messageId === operationId).length
  )
}

export const REQUEST_A = '0d6f3f0e-6b0d-4b8e-9d4c-3f2a1b0c9d8e'
export const REQUEST_B = '1e7a4a1f-7c1e-4c9f-8e5d-4a3b2c1d0e9f'
export const REQUEST_C = '2f8b5b20-8d2f-4da0-9f6e-5b4c3d2e1fa0'
