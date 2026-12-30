import type { AgentSessionMutationEnvelope } from '../../../../shared/agent-session/agent-session-wire'

export type QueuedMessageSendParams = {
  envelope: AgentSessionMutationEnvelope
  messageId: string
  expectedBodyFingerprint?: string
  /** Host release only: the hold it saw, checked again inside the send's own lane. */
  expectHoldReason?: string
}

/** A person's new time, Send, delete or open edit won between the release's decision and its send. */
export async function moved(
  queued: { editHeld: (messageId: string) => Promise<boolean> },
  row: { messageId: string; state: string; holdReason: string | null },
  expectHoldReason: string | undefined
): Promise<boolean> {
  if (expectHoldReason === undefined) {
    return false
  }
  return (
    row.state !== 'waiting' ||
    row.holdReason !== expectHoldReason ||
    (await queued.editHeld(row.messageId))
  )
}
