import type {
  AgentSessionTurnUndoParams,
  AgentSessionTurnUndoResult
} from '../../../../shared/agent-session/lifecycle/turn-undo/agent-session-turn-undo'
import type { StructuredAgentSessionLogger } from '../../agent-session-wire/host/structured-agent-session-logger'
import {
  checkpointWslDistro,
  isGitIndexLockedError,
  type CheckpointGitTarget
} from '../git/git-checkpoint-env'
import { resolveCheckpointCommit } from '../git/git-checkpoint-repo-probe'
import {
  CheckpointTimeoutTracker,
  RESTORE_MUTATION_TIMEOUT_MS,
  turnCheckpointRef,
  workspaceLockKey
} from '../rewind-checkpoint-budget'
import { executeRewindCheckpointCapture } from '../rewind-checkpoint-capture-transaction'
import type { RewindCheckpointRow, RewindCheckpointStorage } from '../rewind-checkpoint-storage'
import { RewindCheckpointIndexWarmer } from '../rewind-checkpoint-index-warmup'
import { applyTurnUndo, classifyTurnUndo, turnUndoVerdict } from './turn-undo-classify'
import {
  TURN_UNDO_PROVIDERS,
  turnUndoAfterKey,
  turnUndoRedoKeys,
  turnUndoScope
} from './turn-undo-keys'
import { turnUndoAgentNote } from './turn-undo-note'

export type TurnUndoRunDeps = {
  storage: RewindCheckpointStorage
  logger: StructuredAgentSessionLogger
  providerOf: (sessionId: string) => string | undefined
  /** The chat itself, or any other chat in its workspace, is working. */
  workspaceBusy: (cwd: string, wslDistro: string | null, sessionId: string) => Promise<boolean>
  runRestore: <T>(row: RewindCheckpointRow, sessionId: string, task: () => Promise<T>) => Promise<T>
  scheduleExcessPrune: (scope: string) => void
  setAgentNote: (sessionId: string, text: string) => void
}

const lookup = (storage: RewindCheckpointStorage, sessionId: string, itemId: string) =>
  storage.read({ kind: 'lookup', sessionId, itemId }).catch(() => null)

async function readyCommit(target: CheckpointGitTarget, row: RewindCheckpointRow | null) {
  return row?.status === 'ready' &&
    row.cwd === target.cwd &&
    row.wslDistro === (target.wslDistro ?? null)
    ? resolveCheckpointCommit(target, row.checkpointRef).catch(() => null)
    : null
}

/** Capture the workspace as one of Undo's own checkpoints; null when it could not be taken. */
async function captureUndoCheckpoint(
  deps: TurnUndoRunDeps,
  base: RewindCheckpointRow,
  scope: string,
  itemId: string
): Promise<string | null> {
  const checkpointRef = turnCheckpointRef(scope, itemId)
  const startedAt = Date.now()
  const timeouts = new CheckpointTimeoutTracker()
  // Undo's own captures warm no index: a background pass would outlive the undo it served.
  const indexWarmer = new RewindCheckpointIndexWarmer(timeouts, deps.logger)
  indexWarmer.dispose()
  await executeRewindCheckpointCapture({
    storage: deps.storage,
    logger: deps.logger,
    timeouts,
    indexWarmer,
    sessionId: scope,
    cwd: base.cwd,
    wslDistro: base.wslDistro,
    checkpointRef,
    lockKey: workspaceLockKey(base.cwd, base.wslDistro),
    baseRow: {
      sessionId: scope,
      itemId,
      checkpointRef,
      cwd: base.cwd,
      wslDistro: base.wslDistro,
      gitCommonDir: null,
      capturedAt: startedAt
    },
    signal: AbortSignal.timeout(RESTORE_MUTATION_TIMEOUT_MS),
    // Warms no index after a timeout either, for the same reason.
    onCaptureTimeout: () => {}
  })
  // A failed save leaves an earlier Undo's row behind; never pair with it.
  const row = await lookup(deps.storage, scope, itemId)
  return row && row.capturedAt >= startedAt
    ? readyCommit({ cwd: base.cwd, wslDistro: base.wslDistro }, row)
    : null
}

/** Preview or apply Undo (or Redo) of one turn's recorded file changes; the chat is untouched. */
export async function runTurnUndo(
  deps: TurnUndoRunDeps,
  params: AgentSessionTurnUndoParams
): Promise<AgentSessionTurnUndoResult> {
  const { sessionId } = params
  if (!TURN_UNDO_PROVIDERS.has(deps.providerOf(sessionId) ?? '')) {
    return { ok: false, reason: 'unsupported-agent' }
  }
  const base = await lookup(deps.storage, sessionId, params.itemId)
  if (!base || base.status !== 'ready') {
    return { ok: false, reason: 'no-checkpoint' }
  }
  // Undo writes through this process's file system; a WSL distro's files are not reachable that way.
  if (checkpointWslDistro(base.cwd, base.wslDistro)) {
    return { ok: false, reason: 'unsupported-location' }
  }
  const scope = turnUndoScope(sessionId)
  const redo = turnUndoRedoKeys(base.itemId)
  const target: CheckpointGitTarget = {
    cwd: base.cwd,
    wslDistro: base.wslDistro,
    timeoutMs: RESTORE_MUTATION_TIMEOUT_MS
  }
  const pair = async () => {
    const [beforeRow, afterRow] =
      params.mode === 'undo'
        ? [base, await lookup(deps.storage, scope, turnUndoAfterKey(base.itemId))]
        : await Promise.all([
            lookup(deps.storage, scope, redo.before),
            lookup(deps.storage, scope, redo.after)
          ])
    const [beforeCommit, afterCommit] = await Promise.all([
      readyCommit(target, beforeRow),
      readyCommit(target, afterRow)
    ])
    return beforeCommit && afterCommit && beforeRow
      ? { beforeCommit, afterCommit, beforeCapturedAt: beforeRow.capturedAt }
      : null
  }
  const classify = async () => {
    const commits = await pair()
    return commits
      ? classifyTurnUndo({ target, ...commits, mode: params.mode, files: params.files })
      : null
  }
  try {
    if (await deps.workspaceBusy(base.cwd, base.wslDistro, sessionId)) {
      return { ok: false, reason: 'workspace-busy' }
    }
    if (!params.apply) {
      const planned = await classify()
      return planned
        ? { ok: true, applied: false, redoable: false, files: verdictsOf(planned) }
        : { ok: false, reason: 'no-checkpoint' }
    }
    return await deps.runRestore(base, sessionId, async (): Promise<AgentSessionTurnUndoResult> => {
      if (await deps.workspaceBusy(base.cwd, base.wslDistro, sessionId)) {
        return { ok: false, reason: 'workspace-busy' }
      }
      const planned = await classify()
      if (!planned) {
        return { ok: false, reason: 'no-checkpoint' }
      }
      // Redo needs the workspace as it stands before anything is written; without it, write nothing.
      if (
        params.mode === 'undo' &&
        !(await captureUndoCheckpoint(deps, base, scope, redo.before))
      ) {
        return { ok: false, reason: 'failed' }
      }
      const written = await applyTurnUndo(planned.units)
      const files = [
        ...written,
        ...planned.outside.map((path) => ({ path, skipped: 'outside-workspace' as const }))
      ]
      const changed = written.filter((file) => 'action' in file).map((file) => file.path)
      // Files are written by now: a failed capture only takes Redo away.
      const redoable =
        params.mode === 'undo' &&
        changed.length > 0 &&
        (await captureUndoCheckpoint(deps, base, scope, redo.after).catch(() => null)) !== null
      deps.scheduleExcessPrune(scope)
      if (changed.length > 0) {
        deps.setAgentNote(sessionId, turnUndoAgentNote(params.mode, changed))
      }
      return { ok: true, applied: true, redoable, files }
    })
  } catch (error) {
    deps.logger.warn("undoing a turn's file changes failed", {
      scope: 'turn-undo',
      sessionId,
      itemId: params.itemId,
      error
    })
    return { ok: false, reason: isGitIndexLockedError(error) ? 'git-index-locked' : 'failed' }
  }
}

function verdictsOf(planned: Awaited<ReturnType<typeof classifyTurnUndo>>) {
  return [
    ...planned.units.flat().map(turnUndoVerdict),
    ...planned.outside.map((path) => ({ path, skipped: 'outside-workspace' as const }))
  ]
}
