import {
  MAILBOX_POINTER_ENTER_ATTEMPTED,
  MAILBOX_POINTER_WRITE_ATTEMPTED
} from '../../db/messages/mailbox-pointer-enter-state'
import type { OrchestrationDb } from '../../db/orchestration-db'
import type {
  OrchestrationMailboxDeliveryFlight,
  OrchestrationMailboxPointerState
} from './mailbox-pointer-state'

/** `refused`: the prompt never reached the agent; `unverifiable`: it may have. */
export type AgentPromptOutcome = 'submitted' | 'refused' | 'unverifiable'
/** Submits a prompt as a turn of the agent's own, without typing into its terminal; `isCurrent`
 *  is asked when the agent takes it, and a stale prompt is refused instead. */
export type AgentPromptChannel = (
  text: string,
  isCurrent: () => boolean
) => Promise<AgentPromptOutcome>

/** A prompt the agent declined is offered again only after this, so a refusing hook cannot spin. */
export const REFUSED_PROMPT_RETRY_MS = 5000

/** Sends a staged pointer through the agent's own prompt channel: one submission stands for the
 *  pointer text and its Enter, so the reservation settles as an Enter does. */
export function submitPointerThroughChannel(args: {
  channel: AgentPromptChannel
  text: string
  ptyId: string
  processIncarnation: string
  /** The terminal the prompt goes to, which takes its questions as the typed path records. */
  terminalHandle: string
  mailboxHandle: string
  newestSequence: number
  flight: OrchestrationMailboxDeliveryFlight
  state: OrchestrationMailboxPointerState
  getDb: () => OrchestrationDb | null
  settle: (
    ptyId: string,
    flight: OrchestrationMailboxDeliveryFlight,
    excludedMailbox?: string | null
  ) => void
  redrive: (mailboxHandle: string, force?: boolean) => void
  /** Whether this terminal still owns the mailbox, as the typed path rechecks before Enter. */
  ownsMailbox: () => boolean
}): void {
  const { ptyId, flight, mailboxHandle, newestSequence, state } = args
  const ids = flight.stagedMessageIds
  const target = { ptyId, processIncarnation: args.processIncarnation }
  const settleWith = (outcome: AgentPromptOutcome): void => {
    if (!state.isCurrentFlight(ptyId, flight)) {
      return
    }
    if (outcome === 'refused') {
      // The flight holds until the release lands: settled first, a working edge would mark the mail delivered.
      try {
        args.getDb()?.releaseMailboxPointerEnter(ids, target, [MAILBOX_POINTER_WRITE_ATTEMPTED])
      } catch {
        setTimeout(() => settleWith(outcome), REFUSED_PROMPT_RETRY_MS).unref?.()
        return
      }
    }
    // Refused mail waits for its scheduled retry, not the parked delivery this settle drains.
    let excluded: string | null = null
    try {
      const db = args.getDb()
      if (outcome === 'submitted') {
        db?.markMailboxPointerEnterAttempted(ids, target)
        db?.settleMailboxPointerEnter(ids, target, [MAILBOX_POINTER_ENTER_ATTEMPTED], {
          taker: { kind: 'terminal', handle: args.terminalHandle },
          // The channel handed the mail to the agent's turn.
          inTurn: true
        })
        if (state.clearWatermark(mailboxHandle, newestSequence, ptyId, flight)) {
          args.redrive(mailboxHandle)
        }
      } else if (outcome === 'refused') {
        if (state.clearWatermark(mailboxHandle, newestSequence, ptyId, flight)) {
          excluded = mailboxHandle
          setTimeout(() => args.redrive(mailboxHandle, true), REFUSED_PROMPT_RETRY_MS).unref?.()
        }
      } else {
        // Like an unverifiable Enter: neither delivery nor a safe resend is proven.
        state.deactivateWatermark(mailboxHandle, newestSequence, ptyId, flight)
      }
    } catch {
      // Runtime teardown can close the DB while a submission is settling.
    } finally {
      args.settle(ptyId, flight, excluded)
    }
  }
  // A retired flight's mail may already be marked delivered by a working edge, so only a current
  // flight refuses: its release still holds the reservation.
  const isCurrent = (): boolean => !state.isCurrentFlight(ptyId, flight) || args.ownsMailbox()
  args.channel(args.text, isCurrent).then(settleWith, () => settleWith('unverifiable'))
}
