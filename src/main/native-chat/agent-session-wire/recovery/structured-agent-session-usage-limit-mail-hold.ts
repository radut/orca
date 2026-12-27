import { groupWaitOver } from './structured-agent-session-usage-limit-published'
import type { StructuredAgentSessionMutationContext } from '../operations/structured-agent-session-mutation-context'
import type { StructuredAgentSessionHost } from '../host/structured-agent-session-host'
import {
  attemptIdentity,
  type HostUsageLimitCut
} from './structured-agent-session-usage-limit-chain'
import { usageLimitAttributionBindingHolds } from './structured-agent-session-usage-limit-relaunch'
import type { UsageLimitAccountHolds } from './structured-agent-session-usage-limit-account-hold'
import {
  usageLimitCutDisposition,
  type UsageLimitContinueAttempt,
  isUsageLimitChatOpen,
  usageLimitAsleep,
  waitingForManualContinue
} from './structured-agent-session-usage-limit-disposition'

export type UsageLimitMailHoldWake = {
  resetsAt: number
  /** Returns true when a chat's mail release actually activated and woke waiting mail. */
  wake: () => Promise<boolean>
}

/** Holds a usage-limited chat's waiting mail until its reset, and wakes it then. */
export function usageLimitMailHoldUpdater(
  context: StructuredAgentSessionMutationContext,
  host: Pick<StructuredAgentSessionHost, 'conversation'> & {
    queued: { refresh: (id: string) => void }
  }
): (
  id: string,
  saved: HostUsageLimitCut,
  cut: HostUsageLimitCut,
  holds: UsageLimitAccountHolds,
  attempts: ReadonlyMap<string, UsageLimitContinueAttempt>
) => UsageLimitMailHoldWake | undefined {
  const { journalDatabase: db } = context.deps
  const emptyCuts = new WeakSet<HostUsageLimitCut>()
  return (id, saved, cut, holds, attempts) => {
    const { store, usageLimitAutoContinue: auto } = context.deps
    // Settings and cancellation can change after a sweep, even before the next card is claimed.
    const binding = holds.attributionBinding(id)
    const key = attemptIdentity(cut)
    const manualDeps = { host: context.deps, now: context.now }
    const current = (sweep = false) => {
      if (cut.resetsAt === undefined) {
        return false
      }
      // Queued mail never spends the one early try: its turn would start a new chain.
      const wait = { ...cut, resetsAt: cut.resetsAt, chain: Math.max(cut.chain, 1) }
      if (groupWaitOver(id, wait, holds, context.now())) {
        return true
      }
      const record = store.getRecord(id)
      const live = attempts.get(id)
      const attempt = live?.identity === key ? live : undefined
      // An unconfirmed final send may already have started the continuation.
      const eligible =
        !attempt?.unconfirmed &&
        (usageLimitCutDisposition({
          cut,
          turnItemId: cut.turnItemId,
          continuable: auto?.isEnabled() !== false,
          cancel: record?.usageLimitContinueCancel,
          attempt
        }) === 'ended' ||
          (auto?.isAutomaticAccountSwitchingOn?.() !== true &&
            waitingForManualContinue(manualDeps, holds, id, cut))) &&
        record?.location.executionHostId === store.hostId &&
        isUsageLimitChatOpen(store, id) &&
        !usageLimitAsleep(auto, record) &&
        usageLimitAttributionBindingHolds(id, context.deps, binding)
      if (!eligible) {
        return false
      }
      const now = context.now()
      if (sweep) {
        holds.askForRelaunchRoom(id, cut, now)
      }
      return holds.ready(id, wait, now)
    }
    const wake = async (): Promise<boolean> => {
      try {
        let liveSession = context.sessions.get(id)
        if (!liveSession) {
          if (emptyCuts.has(saved) || !current(true)) {
            return false
          }
          const head = await db.readers.point({
            sessionId: id,
            operation: { kind: 'metadata' }
          })
          if (head.kind !== 'metadata' || head.queueWaitingCount === 0) {
            emptyCuts.add(saved)
            return false
          }
          if (!current(true)) {
            return false
          }
          liveSession = await host.conversation(id)
        }
        const queue = liveSession.journal.queuedMessages
        const previous = queue.releasedMailTurn
        queue.mailRelease = current(true) ? { turnItemId: cut.turnItemId, current } : undefined
        if (previous !== queue.mailRelease?.turnItemId && queue.waitingCount() !== 0) {
          host.queued.refresh(id)
          return Boolean(queue.mailRelease)
        }
        return false
      } catch (error) {
        context.deps.logger.warn('updating usage-limit mail hold failed', {
          scope: 'usage-limit-continue',
          sessionId: id,
          error
        })
        return false
      }
    }
    try {
      const resetsAt = cut.resetsAt
      const session = context.sessions.get(id)
      if (!session) {
        if (resetsAt === undefined || emptyCuts.has(saved) || !current(true)) {
          return undefined
        }
        return { resetsAt, wake }
      }
      const queue = session.journal.queuedMessages
      const previous = queue.releasedMailTurn
      if (resetsAt === undefined || !current(true)) {
        queue.mailRelease = undefined
        if (previous !== undefined && queue.waitingCount() !== 0) {
          host.queued.refresh(id)
        }
        return undefined
      }
      if (previous === cut.turnItemId || queue.waitingCount() === 0) {
        queue.mailRelease = { turnItemId: cut.turnItemId, current }
        return undefined
      }
      return { resetsAt, wake }
    } catch (error) {
      context.deps.logger.warn('updating usage-limit mail hold failed', {
        scope: 'usage-limit-continue',
        sessionId: id,
        error
      })
      return undefined
    }
  }
}
