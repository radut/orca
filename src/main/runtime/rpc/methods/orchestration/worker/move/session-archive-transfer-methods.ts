import { getAppEnvironment } from '../../../../../../../shared/app-lifecycle/app-environment'
import {
  SessionArchiveDescribeParams,
  SessionArchiveImportAbortParams,
  SessionArchiveImportBeginParams,
  SessionArchiveImportChunkParams,
  SessionArchiveImportCommitParams,
  SessionArchiveReadParams
} from '../../../../../../../shared/rpc-contract/orchestration/orchestration-worker-move-params'
import type { RpcContext } from '../../../../core'
import { OrchestrationError } from '../../../../../orchestration/orchestration-error'
import {
  abortTurnImport,
  beginTurnImport,
  commitTurnImport,
  describeLatestTurn,
  readTurnChunk,
  writeTurnChunk,
  type ArchiveTurnRef
} from '../../../../../orchestration/workers/session-archive/session-archive-transfer'
import { defineOrchestrationMethod } from '../../access/orchestration-method-access'

const userData = (): string => getAppEnvironment().getPath('userData')
const NOTHING = { kind: 'writes', targets: {} } as const

/**
 * Only the paired Orca coordinating a Run may read or write archives here, and only of a Task of
 * that Run (or one this host never ran, which a move brings in). Phones, other desktops and the
 * CLI are refused: transcripts and bundles carry the worker's whole work.
 */
function archiveCaller(ctx: RpcContext, ref: ArchiveTurnRef): string {
  const caller = ctx.orchestrationCaller
  if (caller?.kind !== 'peer') {
    throw new OrchestrationError(
      'permission_denied',
      'Only the Orca coordinating this Run may move its archives. No effects were applied.',
      { effectsApplied: false }
    )
  }
  const task = ctx.runtime.getOrchestrationDb().getTask(ref.taskId)
  if (task && task.run_id !== caller.peerRun.run_id) {
    throw new OrchestrationError(
      'permission_denied',
      `Task ${ref.taskId} belongs to another Run here. No effects were applied.`,
      { effectsApplied: false }
    )
  }
  return caller.peerRun.conversation_id
}

/** The session archive over the paired channel: the coordinator copies a turn between hosts that share no root. */
export const SESSION_ARCHIVE_TRANSFER_METHODS = [
  defineOrchestrationMethod({
    name: 'orchestration.sessionArchiveDescribe',
    access: NOTHING,
    permission: 'workspace',
    params: SessionArchiveDescribeParams,
    handler: (params, ctx) => {
      archiveCaller(ctx, params)
      return describeLatestTurn(userData(), params)
    }
  }),
  defineOrchestrationMethod({
    name: 'orchestration.sessionArchiveRead',
    access: NOTHING,
    permission: 'workspace',
    params: SessionArchiveReadParams,
    handler: (params, ctx) => {
      archiveCaller(ctx, params)
      return readTurnChunk(userData(), params)
    }
  }),
  defineOrchestrationMethod({
    name: 'orchestration.sessionArchiveImportBegin',
    access: NOTHING,
    permission: 'workspace',
    params: SessionArchiveImportBeginParams,
    handler: (params, ctx) =>
      beginTurnImport(userData(), { ...params, owner: archiveCaller(ctx, params) })
  }),
  defineOrchestrationMethod({
    name: 'orchestration.sessionArchiveImportChunk',
    access: NOTHING,
    permission: 'workspace',
    params: SessionArchiveImportChunkParams,
    handler: (params, ctx) => writeTurnChunk({ ...params, owner: archiveCaller(ctx, params) })
  }),
  defineOrchestrationMethod({
    name: 'orchestration.sessionArchiveImportCommit',
    access: NOTHING,
    permission: 'workspace',
    params: SessionArchiveImportCommitParams,
    handler: (params, ctx) =>
      commitTurnImport(userData(), { ...params, owner: archiveCaller(ctx, params) })
  }),
  defineOrchestrationMethod({
    name: 'orchestration.sessionArchiveImportAbort',
    access: NOTHING,
    permission: 'workspace',
    params: SessionArchiveImportAbortParams,
    handler: async (params, ctx) => {
      await abortTurnImport({ ...params, owner: archiveCaller(ctx, params) })
      return { ok: true }
    }
  })
]
