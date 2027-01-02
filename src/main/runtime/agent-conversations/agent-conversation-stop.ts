import type { AgentStopResult } from '../../../shared/agent-conversations/agent-conversation-contracts'
import { structuredAgentSessionPayloadFingerprint } from '../../../shared/agent-session/lifecycle/operations/structured-agent-session-mutation'
import type { RpcContext } from '../rpc/core'
import {
  requireInstalledStructuredHost,
  structuredCallerFor
} from '../rpc/methods/structured-sessions/creation/structured-agent-session-gate'
import { mintAgentSessionOperationId } from '../orchestration/mailbox/structured-pointer/structured-pointer-operation-id'
import { resolveRunningChat } from './agent-conversation-send'

/** `orca agent stop`: the chat's own Stop for the conversation an Orca session ID names. */
export async function stopAgentConversation(
  ctx: RpcContext,
  request: { id: string }
): Promise<AgentStopResult> {
  const { orcaSessionId, sessionId } = await resolveRunningChat(
    ctx,
    request.id,
    'Nothing was stopped.'
  )
  const host = await requireInstalledStructuredHost(ctx, sessionId)
  const result = await host.mutations.cancel(structuredCallerFor(ctx), {
    envelope: {
      sessionId,
      clientOperationId: mintAgentSessionOperationId(Date.now()),
      expectedRuntimeFence: host.deps.store.requireWritableRecord(sessionId).lease.runtimeFence,
      payloadFingerprint: structuredAgentSessionPayloadFingerprint({
        method: 'agentSession.cancel',
        sessionId,
        fields: {}
      })
    }
  })
  return result.ok
    ? { status: result.value.cancelled ? 'stopped' : 'idle', orcaSessionId }
    : {
        status: 'refused',
        orcaSessionId,
        code: result.refusal.code,
        message: result.refusal.message
      }
}
