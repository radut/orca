import { getAppEnvironment } from '../../../../../../../shared/app-lifecycle/app-environment'
import {
  SessionArchiveDescribeParams,
  SessionArchiveImportBeginParams,
  SessionArchiveImportChunkParams,
  SessionArchiveImportCommitParams,
  SessionArchiveReadParams
} from '../../../../../../../shared/rpc-contract/orchestration/orchestration-worker-move-params'
import { defineMethod } from '../../../../core'
import {
  beginTurnImport,
  commitTurnImport,
  describeLatestTurn,
  readTurnChunk,
  writeTurnChunk
} from '../../../../../orchestration/workers/session-archive/session-archive-transfer'

const userData = (): string => getAppEnvironment().getPath('userData')

/** The session archive over the paired channel: the coordinator copies a turn between hosts that do not share a root. */
export const SESSION_ARCHIVE_TRANSFER_METHODS = [
  defineMethod({
    name: 'orchestration.sessionArchiveDescribe',
    permission: 'workspace',
    params: SessionArchiveDescribeParams,
    handler: (params) => describeLatestTurn(userData(), params)
  }),
  defineMethod({
    name: 'orchestration.sessionArchiveRead',
    permission: 'workspace',
    params: SessionArchiveReadParams,
    handler: (params) => readTurnChunk(userData(), params)
  }),
  defineMethod({
    name: 'orchestration.sessionArchiveImportBegin',
    permission: 'workspace',
    params: SessionArchiveImportBeginParams,
    handler: (params) => beginTurnImport(userData(), params)
  }),
  defineMethod({
    name: 'orchestration.sessionArchiveImportChunk',
    permission: 'workspace',
    params: SessionArchiveImportChunkParams,
    handler: async (params) => {
      await writeTurnChunk(userData(), params)
      return { ok: true }
    }
  }),
  defineMethod({
    name: 'orchestration.sessionArchiveImportCommit',
    permission: 'workspace',
    params: SessionArchiveImportCommitParams,
    handler: (params) => commitTurnImport(userData(), params)
  })
]
