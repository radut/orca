import type {
  AgentSessionMutationEnvelope,
  AgentSessionMutationResult
} from '../../../../shared/agent-session/agent-session-wire'
import type { AgentSessionQueuedMessageScheduleResult } from '../../../../shared/agent-session/requests/agent-session-queued-message-wire'
import {
  readScheduledSendHold,
  scheduledSendHoldReason
} from '../../../../shared/agent-session/requests/agent-session-scheduled-send'
import type { MutationPlan } from '../operations/structured-agent-session-mutation-plans'
import type { StructuredAgentSessionMutationContext } from '../operations/structured-agent-session-mutation-context'
import type { StructuredAgentSessionCaller } from '../host/structured-agent-session-host-types'
import { scheduledSendAdmission } from './structured-agent-session-scheduled-send-admission'
import { mutateQueued } from './structured-agent-session-queued-mutations'

/** Sets a new time on a card held for later, a missed one included; any other card is left alone. */
export function scheduleQueuedStructuredAgentMessage(
  context: StructuredAgentSessionMutationContext,
  caller: StructuredAgentSessionCaller,
  params: { envelope: AgentSessionMutationEnvelope; messageId: string; sendAt: number }
): Promise<AgentSessionMutationResult<AgentSessionQueuedMessageScheduleResult>> {
  const { messageId, sendAt } = params
  const plan: MutationPlan<AgentSessionQueuedMessageScheduleResult> = {
    method: 'agentSession.queuedMessageSchedule',
    fields: { messageId, sendAt },
    conversationWrite: true,
    run: async (ctx) => {
      const admission = scheduledSendAdmission(sendAt, () => context.now(), false)
      if (admission && 'refusal' in admission) {
        return { ok: false, refusal: admission.refusal }
      }
      const card = await ctx.journal.queuedMessages.get(messageId)
      if (card?.state !== 'waiting') {
        return { ok: true, value: { status: 'gone', messageId } }
      }
      if (!readScheduledSendHold(card.holdReason)) {
        return { ok: true, value: { status: 'not-scheduled', messageId } }
      }
      await ctx.journal.queuedMessages.hold({
        messageIds: [messageId],
        reason: scheduledSendHoldReason(sendAt)
      })
      return { ok: true, value: { status: 'scheduled', messageId, sendAt } }
    },
    // Setting a time is idempotent: a lost reply reads the card again.
    replay: async (ctx) => {
      const card = await ctx.journal.queuedMessages.get(messageId)
      const hold = readScheduledSendHold(card?.holdReason)
      return hold && !hold.missed && hold.at === sendAt
        ? { status: 'scheduled', messageId, sendAt }
        : null
    }
  }
  return mutateQueued(context, caller, params.envelope, plan)
}
