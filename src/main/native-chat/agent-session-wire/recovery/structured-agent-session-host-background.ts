import type { wakeStructuredMailQueue } from '../../../runtime/orchestration/mailbox/structured-pointer/restored-mail-admission'
import type { StructuredAgentSessionMutationContext } from '../operations/structured-agent-session-mutation-context'
import type { StructuredAgentSessionClientDelivery } from '../publication/subscribers/structured-agent-session-client-delivery'
import type { StructuredAgentSessionHost } from '../host/structured-agent-session-host'
import { StructuredAgentSessionUsageLimitContinue } from './structured-agent-session-usage-limit-continue'
export { startStructuredAgentSessionIdleCompaction as startIdleCompaction } from './structured-agent-session-idle-compaction'
import {
  readMigratedSavedUsageLimitCut,
  readSavedUsageLimitSweepCut,
  readUsageLimitCandidateSessions,
  type HostUsageLimitCut
} from './structured-agent-session-usage-limit-chain'
import { createUsageLimitMailHold } from './structured-agent-session-usage-limit-mail-hold'
import type { UsageLimitAccountHolds } from './structured-agent-session-usage-limit-account-hold'
import {
  isUsageLimitChatOpen,
  type UsageLimitContinueAttempt
} from './structured-agent-session-usage-limit-disposition'
import type { AgentSessionStatusSummary } from '../../../../shared/agent-session/agent-session-wire'
import { agentSessionRunLaunchFence } from '../../../../shared/agent-session/lifecycle/agent-session-run-placement'
import { structuredAgentSessionChildHasOpenWork } from '../termination/structured-agent-session-idle-sweep'
import type { ChildWorkFilter } from '../observations/structured-agent-session-open-child-work'
import { retainedStructuredAgentSessionWork } from '../delivery/structured-agent-session-outgrown-retirement'
import { usageLimitContinueHostCalls } from './structured-agent-session-usage-limit-goal-resume'
import type { UsageLimitContinueDeps } from './structured-agent-session-usage-limit-continue-deps'
import { createAccountSwitchController } from './structured-agent-session-account-switch-controller'
import {
  createUnopenedRootRecovery,
  type UnopenedRootRecovery
} from './structured-agent-session-unopened-root-recovery'
import { hostLowMemoryGate } from './structured-agent-session-low-memory-gate'
import {
  createScheduledSendRelease,
  type ScheduledSendReleaseDeps
} from './structured-agent-session-scheduled-sends'
export type { AccountSwitchVerdict } from './structured-agent-session-switch-verdicts'

export type UsageLimitMailHoldWake = {
  resetsAt: number
  /** Returns true when a chat's mail release actually activated and woke waiting mail. */
  wake: () => Promise<boolean>
}

export type UsageLimitSweepDeps = UsageLimitContinueDeps & {
  accountSwitch?: ReturnType<typeof createAccountSwitchController>
  updateMailHold?: (
    id: string,
    saved: HostUsageLimitCut,
    cut: HostUsageLimitCut,
    holds: UsageLimitAccountHolds,
    attempts: ReadonlyMap<string, UsageLimitContinueAttempt>
  ) => UsageLimitMailHoldWake | undefined
  unopenedRoots?: UnopenedRootRecovery
  stopRootCommits?: () => void
  /** Rides the sweep's timer: other host-held sends that wait for a time. */
  onTick?: () => void
}

export type UsageLimitDeliveryHooks = {
  read: (
    id: string,
    cut: HostUsageLimitCut | null
  ) => AgentSessionStatusSummary['usageLimitContinue']
  holdsEnd?: StructuredAgentSessionUsageLimitContinue['switchHoldsEnd']
}

export function start(
  context: StructuredAgentSessionMutationContext,
  host: Parameters<typeof usageLimitContinueHostCalls>[0] &
    NonNullable<Parameters<typeof wakeStructuredMailQueue>[0]> & {
      reconcileRestartLeases?: () => Promise<void>
      queued: { refresh: (id: string) => void } & Pick<
        ScheduledSendReleaseDeps,
        'queuedMessageSend'
      >
    },
  {
    conversationDelivery,
    clientDelivery: delivery,
    runtimeState
  }: {
    clientDelivery: Pick<
      StructuredAgentSessionClientDelivery,
      'publishStatus' | 'readUsageLimitCut' | 'reobserveTurnEnd'
    >
    conversationDelivery: {
      hasPendingWake(id: string): boolean
      pendingGoneRunRepairs?: {
        bindRecovered(listener: (id: string) => void): void
        promoteOnReaderSuccess(): void
      }
    }
    runtimeState: {
      hasDeliveryWork(id: string, scope?: 'execution'): boolean
      hasDirectActivity(id: string): boolean
    }
  }
): StructuredAgentSessionUsageLimitContinue {
  const { journalDatabase: db } = context.deps
  const readLoaded = (id: string) => delivery.readUsageLimitCut(id, true)
  let limit: StructuredAgentSessionUsageLimitContinue | undefined
  const hasUnreconciled = () => context.deps.store.hasUnreconciledLease()
  const agentBusy = (id: string, filter?: ChildWorkFilter): boolean => {
    const child = context.sessions.get(id)?.child
    return (
      conversationDelivery.hasPendingWake(id) ||
      runtimeState.hasDeliveryWork(id, filter && 'execution') ||
      (child != null &&
        (child.phase === 'starting' ||
          context.childWorkOpen(id, filter) ||
          // Journal activity includes the child work that a filter lets go.
          (filter ? runtimeState.hasDirectActivity(id) : db.isSessionActive(id))))
    )
  }
  const scheduledSends = createScheduledSendRelease({
    database: db,
    logger: context.deps.logger,
    now: context.now,
    settling: hasUnreconciled,
    chatOpen: (id) => isUsageLimitChatOpen(context.deps.store, id),
    fence: (id) => context.deps.store.getConversation(id)?.currentFence,
    agentBusy,
    usageLimited: (id) => limit?.blocksSend(id) ?? Promise.resolve(false),
    serialize: context.serialize,
    openConversation: context.openConversation,
    memory: hostLowMemoryGate(context),
    queuedMessageSend: host.queued.queuedMessageSend
  })
  const unopenedRoots = createUnopenedRootRecovery({
    openDeps: context.deps,
    store: context.deps.store,
    sessions: context.sessions,
    serialize: context.serialize,
    reconcileLeases: async () => {
      await host.reconcileRestartLeases?.()
      return !hasUnreconciled()
    },
    now: context.now,
    hasUnreconciled,
    onRecordsChanged: context.deps.store.onRecordsChanged,
    onExternalCommit: (id) => limit?.invalidateSavedCut(id),
    onRecovered: (id) => limit?.recovered(id),
    logger: context.deps.logger
  })
  limit = new StructuredAgentSessionUsageLimitContinue({
    host: context.deps,
    sessions: context.sessions,
    readLoadedCut: readLoaded,
    readSavedCut: (id) => readSavedUsageLimitSweepCut(db, id),
    readUsageLimitCandidates: (ids) => readUsageLimitCandidateSessions(db, ids),
    readMigratedSavedCut: (id, options) => readMigratedSavedUsageLimitCut(db, id, options),
    onReadSuccess: () => conversationDelivery.pendingGoneRunRepairs?.promoteOnReaderSuccess(),
    serialize: context.serialize,
    agentHasOpenWork: async (id, fence, quota) => {
      const child = context.sessions.get(id)?.child
      if (
        !child ||
        fence > child.fence ||
        fence < agentSessionRunLaunchFence(context.deps.store.getRecord(id), child.fence)
      ) {
        return false
      }
      const work = retainedStructuredAgentSessionWork(context, id)
      const openNonAgent = () => (work.nonAgentChildWorkOpen ?? work.childWorkOpen)(quota)
      return structuredAgentSessionChildHasOpenWork(
        { ...work, childWorkOpen: openNonAgent },
        await work.currentWork()
      )
    },
    ...usageLimitContinueHostCalls(host, context.now, context.deps),
    publish: delivery.publishStatus,
    accountSwitch: createAccountSwitchController(context, host, readLoaded, (id) => {
      limit?.switchSettled(id)
      return delivery.reobserveTurnEnd(id)
    }),
    agentBusy,
    hasRunningCommands: (id) => context.childWorkOpen(id, 'commands'),
    hasLiveAgent: (id) => context.sessions.get(id)?.child != null,
    updateMailHold: createUsageLimitMailHold(context, host),
    unopenedRoots,
    stopRootCommits: db.onSessionCommit(unopenedRoots.committed),
    onTick: scheduledSends.tick,
    now: context.now
  })
  conversationDelivery.pendingGoneRunRepairs?.bindRecovered((id) => limit?.recovered(id))
  limit.start()
  return limit
}

export function opened(
  limit: { forget: (id: string) => void } | undefined,
  queued: { onOpened: (id: string) => void },
  id: string
): void {
  limit?.forget(id)
  queued.onOpened(id)
}

export function closeStatus(
  limit: () => Pick<StructuredAgentSessionUsageLimitContinue, 'evicted'>,
  delivery: Pick<StructuredAgentSessionClientDelivery, 'closeSession'>
): StructuredAgentSessionClientDelivery['closeSession'] {
  return (id, options) => {
    limit().evicted(id)
    delivery.closeSession(id, options)
  }
}

type PublishedHost = Pick<StructuredAgentSessionHost, 'deps'> & {
  usageLimitContinue?: Pick<
    StructuredAgentSessionUsageLimitContinue,
    'readState' | 'switchHoldsEnd'
  >
}

export function published(host: PublishedHost, id: string, cut: HostUsageLimitCut | null) {
  return cut && isUsageLimitChatOpen(host.deps.store, id)
    ? host.usageLimitContinue?.readState(id, cut)
    : undefined
}

export function deliveryHooks(host: PublishedHost): UsageLimitDeliveryHooks {
  return {
    read: (id, cut) => published(host, id, cut),
    holdsEnd: (id, cut) => host.usageLimitContinue?.switchHoldsEnd(id, cut) ?? false
  }
}
