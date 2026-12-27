import {
  refuseUnclassified,
  type AgentSessionWireRefusal
} from '../../../../shared/agent-session/failures/agent-session-wire-refusals'
import {
  scheduledSendHoldReason,
  scheduledSendTimeRefusal
} from '../../../../shared/agent-session/requests/agent-session-scheduled-send'

/** The hold a send set for later is admitted under, or why its time cannot be used. */
export function scheduledSendAdmission(
  sendAt: number | undefined,
  now: () => number,
  command: boolean
): { holdReason: string } | { refusal: AgentSessionWireRefusal } | null {
  if (sendAt === undefined) {
    return null
  }
  // A command never steers or drains past a running turn, so a held one could never go.
  if (command) {
    return {
      refusal: refuseUnclassified(
        'agent_session_operation_invalid',
        "Commands can't be sent later. Send it now, or write it as a message."
      )
    }
  }
  const refusal = scheduledSendTimeRefusal(sendAt, now())
  if (refusal) {
    return {
      refusal: refuseUnclassified(
        'agent_session_operation_invalid',
        refusal === 'past'
          ? 'That time has already passed. Pick a later time.'
          : 'Pick a time within the next year.'
      )
    }
  }
  return { holdReason: scheduledSendHoldReason(sendAt) }
}

/** The admission of a send's own sendAt; commands are refused a later time. */
export function scheduledSendAdmissionFor(
  params: { sendAt?: number; body: { command?: unknown } },
  now: () => number
): { holdReason?: string; refusal?: AgentSessionWireRefusal } | null {
  return scheduledSendAdmission(params.sendAt, now, params.body.command !== undefined)
}
