import { mayDestroyWithoutOwnerEvidence } from '../../../../../../shared/terminal/pty/lifecycle/pty-listed-session'
import type { UnifiedSessionRow } from '../workspace-attribution/resource-usage-merge-types'

/** Skip confirmation only for unbound sessions with proven agent-owner absence; bound or unverifiable sessions must ask. */
export function requiresKillConfirmation(session: UnifiedSessionRow): boolean {
  return session.bound || !mayDestroyWithoutOwnerEvidence(session)
}

/** What the kill dialog asks about: one terminal, or every terminal of a workspace or project. */
export type ResourceKillConfirm = {
  label: string
  sessions: readonly UnifiedSessionRow[]
  /** Set when one row was asked for, so the copy reads as that terminal rather than a batch. */
  single: boolean
  teammateName?: string
}

export function singleKillConfirm(session: UnifiedSessionRow): ResourceKillConfirm {
  return {
    label: session.label,
    sessions: [session],
    single: true,
    ...(session.teammateName ? { teammateName: session.teammateName } : {})
  }
}

/** Kill each confirmed terminal, dropping the ones that ended; true when any could not be ended. */
export async function killConfirmedSessions(
  sessions: readonly UnifiedSessionRow[],
  removeSession: (sessionId: string, incarnationId?: string) => void
): Promise<boolean> {
  const results = await Promise.allSettled(
    sessions.map((session) => window.api.pty.kill(session.sessionId))
  )
  sessions.forEach((session, index) => {
    if (results[index]?.status === 'fulfilled') {
      removeSession(session.sessionId, session.incarnationId)
    }
  })
  return results.some((result) => result.status === 'rejected')
}
