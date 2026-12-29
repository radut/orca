import type { AgentSessionStatusSummary } from '../../../../shared/agent-session/agent-session-wire'

/** The usage-limit stop a chat waits on: one hand-off may answer it. */
export type UsageLimitHandOffWindow = { turnItemId: string; resetsAt: number }

/** The window a waiting chat could hand off from now; null when it is not waiting on one. */
export function usageLimitHandOffWindow(
  summary: Pick<AgentSessionStatusSummary, 'usageLimitContinue'>,
  cancel: { turnItemId: string } | undefined,
  now: number
): UsageLimitHandOffWindow | null {
  const limit = summary.usageLimitContinue
  // A person's "Don't continue" (or an earlier hand-off) already settled this stop.
  if (!limit || (limit.state !== 'scheduled' && limit.state !== 'off')) {
    return null
  }
  if (cancel?.turnItemId === limit.turnItemId) {
    return null
  }
  // Continuing before the reset means a saved account with room takes it.
  const continueAt = limit.continueAt ?? limit.resetsAt
  if (continueAt <= now || continueAt < limit.resetsAt) {
    return null
  }
  return { turnItemId: limit.turnItemId, resetsAt: limit.resetsAt }
}

/** At most one automatic hand-off per chat per limit window: the stopped turn names the window,
 *  so a moved reset time or a later resumed auto-continue never claims it again. */
export class UsageLimitHandOffClaims {
  private readonly claimed = new Map<string, string>()

  claim(sessionId: string, window: UsageLimitHandOffWindow): boolean {
    if (this.claimed.get(sessionId) === window.turnItemId) {
      return false
    }
    this.claimed.set(sessionId, window.turnItemId)
    return true
  }
}
