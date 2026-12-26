import {
  readWholeAgentSessionFailureFact,
  type AgentSessionFailureFact
} from '../failures/agent-session-failure'
import type { AgentJournalRenderItem } from '../journal/agent-session-journal-types'
import { START_REFUSAL_RESUMABLE } from '../failures/agent-session-start-refusal-resumable'
import type { AgentTurnOutcome } from '../../agent-status/lifecycle/agent-turn-outcome'

/** Why a chat's agent is not running: it could not start, it exited on its own, or Orca stopped a start that hung. */
export type AgentSessionResurrectionReason = 'startFailed' | 'exited' | 'startStopped'

/** A chat whose agent is down, as the host that runs it sees it. Host memory only; older hosts omit it. */
export type AgentSessionResurrection = {
  reason: AgentSessionResurrectionReason
  /** When the last try to bring the agent back ended; absent before the first. */
  lastTryAt?: number
  lastTryFailed?: true
  /** When the next automatic try runs; absent when none is scheduled (setting off, or a try cannot help). */
  nextTryAt?: number
  /** A try is running now. */
  trying?: true
}

/** 10 s, 1 min, 5 min, then every 30 min. */
export const AGENT_SESSION_RESURRECTION_BACKOFF_MS = [10_000, 60_000, 300_000, 1_800_000] as const

export function agentSessionResurrectionDelayMs(triesSoFar: number): number {
  const steps = AGENT_SESSION_RESURRECTION_BACKOFF_MS
  return steps[Math.min(triesSoFar, steps.length - 1)]!
}

/** The reason a settled chat's agent is down, or null when its last turn says nothing about that. */
export function agentSessionResurrectionReason(
  failure: AgentSessionFailureFact | undefined,
  turnOutcome: AgentTurnOutcome | undefined
): { reason: AgentSessionResurrectionReason; automatic: boolean } | null {
  if (turnOutcome === 'interruption') {
    return { reason: 'exited', automatic: true }
  }
  if (turnOutcome !== 'failure' || !failure) {
    return null
  }
  const { kind } = failure
  if (kind === 'providerExited') {
    return { reason: 'exited', automatic: true }
  }
  if (kind === 'hostStopped') {
    return { reason: 'startStopped', automatic: true }
  }
  if (kind === 'providerStartFailed' || kind === 'hostFault') {
    return { reason: 'startFailed', automatic: true }
  }
  if (kind !== 'startFailed' && kind !== 'restartFailed') {
    return null
  }
  const code = failure.refusal?.code
  // Held by a terminal agent, or no stored chat left to run: only a person can change that.
  const automatic =
    failure.refusal?.details?.reason !== 'claimConflicted' &&
    (code === undefined || START_REFUSAL_RESUMABLE[code])
  return { reason: 'startFailed', automatic }
}

export function agentSessionResurrectionsEqual(
  a: AgentSessionResurrection | undefined,
  b: AgentSessionResurrection | undefined
): boolean {
  return (
    a?.reason === b?.reason &&
    a?.lastTryAt === b?.lastTryAt &&
    a?.lastTryFailed === b?.lastTryFailed &&
    a?.nextTryAt === b?.nextTryAt &&
    a?.trying === b?.trying
  )
}

/** The error row that says why the agent is down: the newest one since the person's last message. */
export function agentSessionDownRowId(items: readonly AgentJournalRenderItem[]): string | null {
  for (let index = items.length - 1; index >= 0; index--) {
    const { body, itemId } = items[index]!
    if (body.kind === 'message' && body.role === 'user') {
      return null
    }
    if (body.kind === 'status' && body.failure) {
      const fact = readWholeAgentSessionFailureFact(body.failure)
      if (fact && agentSessionResurrectionReason(fact, 'failure')) {
        return itemId
      }
    }
  }
  return null
}
