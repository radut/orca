import { memoryHoldReason } from '../../../../shared/agent-session/requests/agent-session-memory-hold'
import type { StructuredAgentSessionMutationContext } from '../operations/structured-agent-session-mutation-context'
import { hostLowMemoryGate } from '../recovery/structured-agent-session-low-memory-gate'
import type { StructuredSendAdmissionParams } from './structured-agent-session-send-admission'

/** A running agent takes the message after its turn anyway, so only a start or a wake waits. */
function agentWorking(context: StructuredAgentSessionMutationContext, sessionId: string): boolean {
  const child = context.sessions.get(sessionId)?.child
  return (
    child != null &&
    (child.phase === 'starting' ||
      context.childWorkOpen(sessionId) ||
      context.deps.journalDatabase.isSessionActive(sessionId))
  )
}

/** While the host is low on memory, a new message that would start or wake an agent waits as a
 *  held card; continuations, commands and replies never do. */
export function memoryHoldAdmission(
  context: StructuredAgentSessionMutationContext,
  sessionId: string,
  params: StructuredSendAdmissionParams,
  queueOnly: boolean
): { holdReason: string } | null {
  const newMessage =
    (params.userSend === true ||
      params.personsMessage === true ||
      params.body.from !== undefined) &&
    params.body.command === undefined
  const continues =
    params.continuation === true ||
    params.usageLimitContinuation !== undefined ||
    params.usageLimitContinuationOfTurnItemId !== undefined ||
    params.failedTurnContinuationOfTurnItemId !== undefined ||
    params.expectedContinuationLaunch !== undefined ||
    params.steerIntoTurnItemId !== undefined
  if (queueOnly || !newMessage || continues || !hostLowMemoryGate(context).holdsNewWork()) {
    return null
  }
  return agentWorking(context, sessionId) ? null : { holdReason: memoryHoldReason(context.now()) }
}
