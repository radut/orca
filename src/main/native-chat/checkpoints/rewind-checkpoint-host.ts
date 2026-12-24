import { waitForPromiseWithSignal } from '../../../shared/concurrency/abort-signal-reason'
import { agentJournalSubmissionKey } from '../../../shared/agent-session/journal/agent-session-journal-item-key'
import type { AgentSessionRewindCheckpointAvailability } from '../../../shared/agent-session/lifecycle/rewind/agent-session-rewind'
import type { AgentSessionRewindReason } from '../../../shared/agent-session/lifecycle/rewind/agent-session-rewind-reasons'
import type {
  StructuredAgentSessionHostDeps,
  StructuredAgentSessionHostSession
} from '../agent-session-wire/host/structured-agent-session-host-types'
import { hostStructuredAgentSessionCurrentWork } from '../agent-session-wire/observations/structured-agent-session-host-current-work'
import { rewindCheckpointStorage } from './rewind-checkpoint-storage'
import { RewindCheckpointService, type RewindFileRestoreOutcome } from './rewind-checkpoint-service'
import {
  ACTIVE_RESTORE_SCOPE_TIMEOUT_MS,
  createRestoreFenceDeadline,
  normalizeWorkspaceWslDistro,
  resolveWorkspaceScope,
  WorkspaceRestoreWaitTimeoutError,
  workspaceScopesOverlap,
  type WorkspaceScope
} from './rewind-checkpoint-workspace-scope'
import { createTurnUndoHost } from './turn-undo/turn-undo-host'

export type StructuredAgentSessionRewindCheckpoints = {
  captureTurnBaseline: (
    sessionId: string,
    clientMessageId: string,
    signal?: AbortSignal,
    skipSnapshot?: boolean
  ) => Promise<void>
  checkRewindCheckpoint: (
    sessionId: string,
    itemId: string,
    signal?: AbortSignal
  ) => Promise<AgentSessionRewindCheckpointAvailability>
  preflightRestoreForRewind: (
    sessionId: string,
    itemId: string
  ) => Promise<AgentSessionRewindReason | null>
  restoreForRewind: (
    sessionId: string,
    itemId: string,
    operationId: string
  ) => Promise<RewindFileRestoreOutcome>
  pruneAfterRewind: (sessionId: string, removedItemIds: readonly string[]) => Promise<void>
  wrapObserveCommittedRows: (
    upstream?: StructuredAgentSessionHostDeps['observeCommittedRows']
  ) => NonNullable<StructuredAgentSessionHostDeps['observeCommittedRows']>
  deleteSessionCheckpoints: (sessionId: string) => Promise<void>
  turnUndo: ReturnType<typeof createTurnUndoHost>['turnUndo']
  turnUndoCompletionSubscriber: ReturnType<typeof createTurnUndoHost>['turnCompletionSubscriber']
}

export function createStructuredAgentSessionRewindCheckpoints(
  readHost: () => {
    deps: StructuredAgentSessionHostDeps
    sessions: ReadonlyMap<string, StructuredAgentSessionHostSession>
    conversationDelivery?: { loop: { isRunning: (id: string) => boolean } }
    runtimeState: {
      hasDeliveryWork: (id: string) => boolean
      startFlights?: { has: (id: string) => boolean; startingSessionIds: () => string[] }
    }
    clientDelivery: { childWorkOpen: (id: string) => boolean }
    now: () => number
  }
): StructuredAgentSessionRewindCheckpoints {
  let service: RewindCheckpointService | null = null
  const getService = (): RewindCheckpointService => {
    if (!service) {
      const { deps, now } = readHost()
      service = new RewindCheckpointService(
        rewindCheckpointStorage(deps.journalDatabase),
        deps.logger,
        now
      )
    }
    return service
  }

  const resolveSessionDirectory = async (
    sessionId: string,
    signal?: AbortSignal,
    failClosedOnRestoreTimeout = false
  ): Promise<{ cwd: string; wslDistro: string | null } | null> => {
    if (signal?.aborted) {
      return null
    }
    const { deps } = readHost()
    const record = deps.store.getRecord(sessionId)
    if (!record) {
      return null
    }
    const wslDistro = record.location.wslDistro ?? null
    if (record.launchDirectory) {
      return { cwd: record.launchDirectory, wslDistro }
    }
    if (!deps.resolveWorkspacePath) {
      return null
    }
    const deadline = failClosedOnRestoreTimeout
      ? createRestoreFenceDeadline(signal, ACTIVE_RESTORE_SCOPE_TIMEOUT_MS)
      : null
    try {
      const resolved = deps.resolveWorkspacePath(record.location.workspaceId)
      const waitSignal = deadline?.signal ?? signal
      const cwd = await (waitSignal ? waitForPromiseWithSignal(resolved, waitSignal) : resolved)
      return cwd ? { cwd, wslDistro } : null
    } catch {
      if (deadline?.timedOut() && !signal?.aborted && service?.hasActiveRestore(sessionId)) {
        throw new WorkspaceRestoreWaitTimeoutError()
      }
      return null
    } finally {
      deadline?.cleanup()
    }
  }

  const sessionActive = async (sessionId: string, signal?: AbortSignal): Promise<boolean> => {
    const { deps, sessions, conversationDelivery, runtimeState, clientDelivery } = readHost()
    return (
      (runtimeState.startFlights?.has(sessionId) ?? false) ||
      (conversationDelivery?.loop.isRunning(sessionId) ?? false) ||
      runtimeState.hasDeliveryWork(sessionId) ||
      clientDelivery.childWorkOpen(sessionId) ||
      (
        await hostStructuredAgentSessionCurrentWork(
          { store: deps.store, sessions },
          sessionId,
          signal
        ).catch(() => null)
      )?.working() === true
    )
  }

  const isWorkspaceBusy = async (
    cwd: string,
    wslDistro: string | null,
    excludingSessionId: string,
    signal?: AbortSignal
  ): Promise<boolean> => {
    if (signal?.aborted) {
      return false
    }
    const { deps, sessions, runtimeState } = readHost()
    const targetRecord = deps.store.getRecord(excludingSessionId)
    const targetWorkspaceId = targetRecord?.location.workspaceId
    const targetDistro = normalizeWorkspaceWslDistro(cwd, wslDistro)
    let targetScope: WorkspaceScope | null = null
    const candidateSessionIds = new Set<string>([
      ...sessions.keys(),
      ...(runtimeState.startFlights?.startingSessionIds() ?? [])
    ])
    for (const otherId of candidateSessionIds) {
      if (signal?.aborted) {
        return false
      }
      if (otherId === excludingSessionId) {
        continue
      }
      const otherRecord = deps.store.getRecord(otherId)
      if (!otherRecord) {
        continue
      }
      // Filter directory overlap BEFORE querying journal current work so unrelated chats pay zero reads.
      let overlaps =
        targetWorkspaceId !== undefined && otherRecord.location.workspaceId === targetWorkspaceId
      if (!overlaps) {
        const otherDir = await resolveSessionDirectory(otherId, signal)
        if (!otherDir) {
          continue
        }
        if (normalizeWorkspaceWslDistro(otherDir.cwd, otherDir.wslDistro) !== targetDistro) {
          continue
        }
        if (otherDir.cwd === cwd) {
          overlaps = true
        } else {
          targetScope ??= await resolveWorkspaceScope(cwd, wslDistro, {
            resolveWslTopLevel: true,
            resolveWslRealPath: true,
            ...(signal ? { signal } : {})
          })
          const otherScope = await resolveWorkspaceScope(otherDir.cwd, otherDir.wslDistro, {
            resolveWslRealPath: true,
            ...(signal ? { signal } : {})
          })
          overlaps = workspaceScopesOverlap(targetScope, otherScope)
        }
      }
      if (overlaps && (await sessionActive(otherId, signal))) {
        return true
      }
    }
    return false
  }

  const turnUndo = createTurnUndoHost({
    getService,
    providerOf: (sessionId) => readHost().deps.store.getRecord(sessionId)?.provider,
    workspaceOf: (sessionId) => readHost().deps.store.getRecord(sessionId)?.location.workspaceId,
    sessionActive: (sessionId) => sessionActive(sessionId),
    isWorkspaceBusy
  })

  return {
    turnUndo: turnUndo.turnUndo,
    turnUndoCompletionSubscriber: turnUndo.turnCompletionSubscriber,
    captureTurnBaseline: async (sessionId, clientMessageId, signal, skipSnapshot) => {
      // Every new send ends the pending turn's claim to an after-turn checkpoint, captured or not.
      turnUndo.beforeBaseline(sessionId)
      const { deps } = readHost()
      const record = deps.store.getRecord(sessionId)
      const shouldCapture =
        skipSnapshot !== true &&
        Boolean(record && deps.agents.registration(record.provider)?.definition.capabilities.rewind)
      const workspaceId = record?.location.workspaceId
      if (!shouldCapture) {
        if (service?.hasActiveRestore(sessionId)) {
          const dir = await resolveSessionDirectory(sessionId, signal, true)
          if (signal?.aborted) {
            return
          }
          await service.waitForWorkspaceRestore(
            dir?.cwd ?? null,
            dir?.wslDistro ?? null,
            signal,
            sessionId,
            workspaceId
          )
        }
        return
      }
      const dir = await resolveSessionDirectory(
        sessionId,
        signal,
        Boolean(service?.hasActiveRestore(sessionId))
      )
      if (signal?.aborted) {
        return
      }
      if (!dir) {
        if (service?.hasActiveRestore(sessionId) && workspaceId !== undefined) {
          await service.waitForWorkspaceRestore(null, null, signal, sessionId, workspaceId)
        }
        return
      }
      const turn = {
        itemId: agentJournalSubmissionKey(clientMessageId),
        cwd: dir.cwd,
        wslDistro: dir.wslDistro,
        ...(workspaceId !== undefined ? { workspaceId } : {})
      }
      await getService().captureTurnBaseline({ sessionId, ...turn, signal })
      if (!signal?.aborted) {
        turnUndo.afterBaseline(sessionId, turn)
      }
    },
    checkRewindCheckpoint: (sessionId, itemId, signal) =>
      getService().checkRewindCheckpoint({ sessionId, itemId, isWorkspaceBusy, signal }),
    preflightRestoreForRewind: (sessionId, itemId) =>
      getService().preflightRestoreForRewind({ sessionId, itemId, isWorkspaceBusy }),
    restoreForRewind: (sessionId, itemId, operationId) => {
      const workspaceId = readHost().deps.store.getRecord(sessionId)?.location.workspaceId
      return getService().restoreForRewind({
        sessionId,
        itemId,
        operationId,
        ...(workspaceId !== undefined ? { workspaceId } : {}),
        isWorkspaceBusy
      })
    },
    pruneAfterRewind: (sessionId, removedItemIds) =>
      getService().pruneAfterRewind(sessionId, removedItemIds),
    wrapObserveCommittedRows: (upstream) => (sessionId, journal, rows) => {
      upstream?.(sessionId, journal, rows)
      const removed = rows?.publication?.removedItemIds
      if (removed && removed.length > 0) {
        const rewind = readHost().deps.store.getRecord(sessionId)?.rewind
        const keepFailedTarget =
          rewind?.filesRestored === false
            ? new Set([rewind.itemId, ...(rewind.providerItemId ? [rewind.providerItemId] : [])])
            : null
        const toPrune = keepFailedTarget
          ? removed.filter((id) => !keepFailedTarget.has(id))
          : removed
        if (toPrune.length > 0) {
          void getService().pruneAfterRewind(sessionId, toPrune)
          void turnUndo.pruneAfterRewind(sessionId, toPrune)
        }
      }
    },
    deleteSessionCheckpoints: async (sessionId) => {
      await Promise.all([
        getService().deleteSessionCheckpoints(sessionId),
        turnUndo.deleteSessionCheckpoints(sessionId)
      ])
    }
  }
}
