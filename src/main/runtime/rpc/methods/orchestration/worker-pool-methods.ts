import { WorkerPoolStatusParams } from '../../../../../shared/rpc-contract/orchestration/orchestration-worker-pool-params'
import { defineOrchestrationMethod } from './access/orchestration-method-access'

export const ORCHESTRATION_WORKER_POOL_METHODS = [
  defineOrchestrationMethod({
    name: 'orchestration.workerPoolStatus',
    access: { kind: 'reads', targets: {}, collection: true },
    permission: 'workspace',
    params: WorkerPoolStatusParams,
    handler: async (params, { runtime }) => {
      const { getRuntimeEnvironmentRegistryRoot } =
        await import('../../../../ipc/runtime-environments/catalog/runtime-environment-registry-root')
      const { readWorkerPoolStatus } =
        await import('../../../orchestration/worker-pools/worker-pool-status')
      return readWorkerPoolStatus(runtime, getRuntimeEnvironmentRegistryRoot(), params.pool)
    }
  })
]
