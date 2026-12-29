import { wakeStructuredMailQueue } from '../../../runtime/orchestration/mailbox/structured-pointer/restored-mail-admission'
import { groupWaitOver } from './structured-agent-session-usage-limit-published'
import { AUTO_CONTINUE_GRACE_MS } from '#shared/bots/core/bot-usage-limit-stop'
import { NATIVE_CHAT_USAGE_LIMIT_MAX_OVERDUE_MS } from '#shared/native-chat/transcript/continuation/native-chat-usage-limit-cut'
import { eligibleAccountSwitchCut } from './structured-agent-session-switch-eligibility'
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
  host: Pick<StructuredAgentSessionHost, 'conversation'> &
    NonNullable<Parameters<typeof wakeStructuredMailQueue>[0]> & {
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
      const now = context.now()
      const record = store.getRecord(id)
      const live = attempts.get(id)
      const attempt = live?.identity === key ? live : undefined
      // An unconfirmed final send may already have started the continuation.
      const guardsClear = () =>
        !attempt?.unconfirmed &&
        record?.location.executionHostId === store.hostId &&
        isUsageLimitChatOpen(store, id) &&
        !usageLimitAsleep(auto, record) &&
        usageLimitAttributionBindingHolds(id, context.deps, binding)
      const { turnEndedAt, resetsAt = 0 } = cut
      // No continue comes for a limit that names no reset or ended over a day ago: its mail gets one
      // try a while after the turn.
      if (
        now - resetsAt > NATIVE_CHAT_USAGE_LIMIT_MAX_OVERDUE_MS &&
        !holds.schedulable(id, cut, now)
      ) {
        return (
          record !== null &&
          turnEndedAt !== undefined &&
          now > Math.max(turnEndedAt, resetsAt) + AUTO_CONTINUE_GRACE_MS &&
          guardsClear() &&
          !holds.readsSpent(id, now) &&
          (!eligibleAccountSwitchCut(
            context.deps,
            id,
            cut,
            auto?.isAutomaticAccountSwitchingOn?.() === true,
            () => false
          ) ||
            (auto?.earliestSwitchResetAt?.(record, now, turnEndedAt) === undefined &&
              auto?.automaticSwitchAdapters?.get(record.provider)?.idle() !== false))
        )
      }
      if (cut.resetsAt === undefined) {
        return false
      }
      // Queued mail never spends the one early try: its turn would start a new chain.
      const wait = { ...cut, resetsAt: cut.resetsAt, chain: Math.max(cut.chain, 1) }
      if (groupWaitOver(id, wait, holds, now)) {
        return true
      }
      const eligible =
        (usageLimitCutDisposition({
          cut,
          turnItemId: cut.turnItemId,
          continuable: auto?.isEnabled() !== false,
          cancel: record?.usageLimitContinueCancel,
          attempt
        }) === 'ended' ||
          (auto?.isAutomaticAccountSwitchingOn?.() !== true &&
            waitingForManualContinue(manualDeps, holds, id, cut))) &&
        guardsClear()
      if (!eligible) {
        return false
      }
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
          // The limit's end is the only news that comes for mail a restart holds behind it.
          if (
            queue.mailRelease &&
            (await queue.pauses()).some(({ reason }) => reason === 'restarted')
          ) {
            void wakeStructuredMailQueue(host, id, `orca_session_id:${id}`)
          }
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
      const resetsAt = cut.resetsAt ?? cut.turnEndedAt ?? 0
      const session = context.sessions.get(id)
      if (!session) {
        if (emptyCuts.has(saved) || !current(true)) {
          return undefined
        }
        return { resetsAt, wake }
      }
      const queue = session.journal.queuedMessages
      const previous = queue.releasedMailTurn
      if (!current(true)) {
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
