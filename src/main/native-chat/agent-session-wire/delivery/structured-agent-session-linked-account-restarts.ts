import { linkedChatAccount } from '../../../agent-logins/agent-login-chat-account'
import { isUsageLimitChatOpen } from '../recovery/structured-agent-session-usage-limit-disposition'
import type {
  StructuredAgentSessionHostSession,
  StructuredAgentSessionHostDeps
} from '../host/structured-agent-session-host-types'
import type { StructuredAgentSessionStartClaim } from '../startup/structured-agent-session-agent-start'
import type { StructuredAgentSessionLogger } from '../host/structured-agent-session-logger'

export function createLinkedAccountRestarts(
  host: {
    sessions: ReadonlyMap<string, StructuredAgentSessionHostSession>
    serialize: <T>(sessionId: string, task: () => Promise<T>) => Promise<T>
    deps: Pick<StructuredAgentSessionHostDeps, 'store' | 'usageLimitAutoContinue'> & {
      logger: StructuredAgentSessionLogger
    }
    startProviderChild: (sessionId: string) => Promise<StructuredAgentSessionStartClaim>
  },
  hooks: {
    delivering: (sessionId: string) => boolean
    retire: (sessionId: string, committed: () => boolean) => Promise<void>
  }
) {
  const input = {
    ...hooks,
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
    dispose: () => pending.clear()
  }
}
