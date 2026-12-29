import type { AgentJournalSubmission } from '../../../../shared/agent-session/journal/agent-session-journal-types'
import { linkedChatAccount } from '../../../agent-logins/agent-login-chat-account'
import { isUsageLimitChatOpen } from '../recovery/structured-agent-session-usage-limit-disposition'
import type {
  StructuredAgentSessionHostSession,
  StructuredAgentSessionHostDeps
} from '../host/structured-agent-session-host-types'
import type { StructuredAgentSessionStartClaim } from '../startup/structured-agent-session-agent-start'
import type { StructuredAgentSessionLogger } from '../host/structured-agent-session-logger'
import type { SqlAgentSessionJournal } from '../../agent-session-journal/store/journal-sql-store'

/** The delivery members a linked restart wraps; generic so the delivery's inferred type stays acyclic. */
type LinkedRestartDelivery = {
  closed: (sessionId: string) => void
  afterCommit: (sessionId: string, journal: SqlAgentSessionJournal) => void
  afterSettleEdge: (sessionId: string, journal: SqlAgentSessionJournal) => void
  offAccount: (sessionId: string, committed: () => boolean) => Promise<void>
  dispose: () => void
}

/** A linked-account restart starts the child with no submission behind it. */
export type StartProviderChild = (
  sessionId: string,
  submission?: Pick<AgentJournalSubmission, 'clientMessageId' | 'origin' | 'queuedMessageId'>
) => Promise<StructuredAgentSessionStartClaim>

export function createLinkedAccountRestarts(
  host: {
    sessions: ReadonlyMap<string, StructuredAgentSessionHostSession>
    serialize: <T>(sessionId: string, task: () => Promise<T>) => Promise<T>
    deps: Pick<StructuredAgentSessionHostDeps, 'store' | 'usageLimitAutoContinue'> & {
      logger: StructuredAgentSessionLogger
    }
    startProviderChild: StartProviderChild
  },
  loop: () => { isRunning: (sessionId: string) => boolean },
  retireOutgrown: (
    sessionId: string,
    continuingId: undefined,
    next: undefined,
    committed: () => boolean
  ) => Promise<unknown>
) {
  const input = {
    delivering: (sessionId: string) => loop().isRunning(sessionId),
    retire: (sessionId: string, committed: () => boolean) =>
      retireOutgrown(sessionId, undefined, undefined, committed),
    sessions: host.sessions,
    serialize: host.serialize,
    deps: host.deps,
    start: host.startProviderChild,
    logger: host.deps.logger
  }
  const pending = new Map<string, () => boolean>()
  const scheduled = new Set<string>()
  const warn = (sessionId: string, error: unknown) =>
    input.logger.warn('switching a linked chat account failed', {
      scope: 'linked-account-restart',
      sessionId,
      error
    })

  const readyAccount = (id: string): string | undefined => {
    const record = input.deps.store.getRecord(id)
    if (
      record &&
      isUsageLimitChatOpen(input.deps.store, id) &&
      !input.deps.usageLimitAutoContinue?.isWorkspaceAsleep(record.location.workspaceId)
    ) {
      return linkedChatAccount(record)?.accountId
    }
    return undefined
  }

  function wake(sessionId: string): void {
    if (!pending.has(sessionId) || scheduled.has(sessionId)) {
      return
    }
    scheduled.add(sessionId)
    void input
      .serialize(sessionId, async () => {
        scheduled.delete(sessionId)
        const committed = pending.get(sessionId)
        const session = input.sessions.get(sessionId)
        const selected = readyAccount(sessionId)
        if (!committed?.() || !selected || !session?.child) {
          pending.delete(sessionId)
          return null
        }
        if (session.child.accountKey === selected) {
          pending.delete(sessionId)
          return null
        }
        if (input.delivering(sessionId)) {
          return null
        }
        const { submission } = await session.journal.reads.input({ kind: 'first-queued' })
        if (submission) {
          return null
        }
        await input.retire(sessionId, committed)
        if (session.child) {
          return null
        }
        // A limited turn's continuation owns the next start and needs the cut's launch identity.
        const cut = await session.journal.reads.usageLimitCut()
        const latest = pending.get(sessionId)
        pending.delete(sessionId)
        return !cut && latest?.() && readyAccount(sessionId) ? input.start(sessionId) : null
      })
      .then((claim) => claim?.outcome)
      .catch((error: unknown) => {
        scheduled.delete(sessionId)
        warn(sessionId, error)
      })
  }

  return {
    request(sessionId: string, committed: () => boolean): void {
      pending.set(sessionId, committed)
      wake(sessionId)
    },
    /** A linked login's chat restarts on the same session; false for any other chat. */
    requestIfLinked(sessionId: string, committed: () => boolean): boolean {
      const record = input.deps.store.getRecord(sessionId)
      if (!record || !linkedChatAccount(record)) {
        return false
      }
      this.request(sessionId, committed)
      return true
    },
    wake,
    /** `then`, with this chat's pending restart dropped first. */
    forgetFirst:
      (then: (sessionId: string) => void) =>
      (sessionId: string): void => {
        pending.delete(sessionId)
        then(sessionId)
      },
    /** `then`, with this chat's pending restart woken first. */
    wakeFirst:
      <Rest extends unknown[]>(then: (sessionId: string, ...rest: Rest) => void) =>
      (sessionId: string, ...rest: Rest): void => {
        wake(sessionId)
        then(sessionId, ...rest)
      },
    dispose: () => pending.clear(),
    /** The delivery with linked restarts woven in: woken on commits, dropped on close, and
     *  requested instead of a retire when the chat's linked account moves. */
    around<D extends LinkedRestartDelivery>(delivery: D): D {
      return {
        ...delivery,
        closed: this.forgetFirst(delivery.closed),
        afterCommit: this.wakeFirst(delivery.afterCommit),
        afterSettleEdge: this.wakeFirst(delivery.afterSettleEdge),
        offAccount: async (sessionId, committed) =>
          this.requestIfLinked(sessionId, committed)
            ? undefined
            : delivery.offAccount(sessionId, committed),
        dispose: () => {
          delivery.dispose()
          pending.clear()
        }
      }
    }
  }
}
