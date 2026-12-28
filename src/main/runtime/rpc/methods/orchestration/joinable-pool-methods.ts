import {
  JoinablePoolCreateParams,
  JoinablePoolListParams,
  JoinablePoolNameParams,
  WorkerImageGetParams,
  WorkerImageSetParams
} from '../../../../../shared/orchestration/worker-join/worker-join-params'
import { WORKER_JOIN_METHODS } from '../../../../../shared/orchestration/worker-join/worker-join-methods'
import { defineOrchestrationMethod } from './access/orchestration-method-access'

const admin = () => import('../../../orchestration/worker-join/joinable-pool-admin')

export const ORCHESTRATION_JOINABLE_POOL_METHODS = [
  defineOrchestrationMethod({
    name: WORKER_JOIN_METHODS.poolCreate,
    access: { kind: 'localOnly', targets: {} },
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'execution-host', teammate: 'refused' },
    params: JoinablePoolCreateParams,
    handler: async (params, ctx) =>
      (await admin()).createJoinablePoolAsOwner(ctx.runtime, params.pool, ctx)
  }),
  defineOrchestrationMethod({
    name: WORKER_JOIN_METHODS.poolList,
    access: { kind: 'reads', targets: {}, collection: true },
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'execution-host', teammate: 'refused' },
    params: JoinablePoolListParams,
    handler: async (_params, { runtime }) => (await admin()).listJoinablePoolDetails(runtime)
  }),
  defineOrchestrationMethod({
    name: WORKER_JOIN_METHODS.poolDelete,
    access: { kind: 'localOnly', targets: {} },
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'execution-host', teammate: 'refused' },
    params: JoinablePoolNameParams,
    handler: async (params, ctx) =>
      (await admin()).deleteJoinablePoolAsOwner(ctx.runtime, params.pool, ctx)
  }),
  defineOrchestrationMethod({
    name: WORKER_JOIN_METHODS.poolBundle,
    access: { kind: 'localOnly', targets: {} },
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: JoinablePoolNameParams,
    handler: async (params, ctx) =>
      (await admin()).joinablePoolBundleAsOwner(ctx.runtime, params.pool, ctx)
  }),
  defineOrchestrationMethod({
    name: WORKER_JOIN_METHODS.workerImageGet,
    access: { kind: 'reads', targets: {}, collection: true },
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: WorkerImageGetParams,
    handler: async (_params, { runtime }) => (await admin()).workerImageStatus(runtime)
  }),
  defineOrchestrationMethod({
    name: WORKER_JOIN_METHODS.workerImageSet,
    access: { kind: 'localOnly', targets: {} },
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: WorkerImageSetParams,
    handler: async (params, ctx) => (await admin()).setWorkerImageAsOwner(ctx.runtime, params, ctx)
  })
]
