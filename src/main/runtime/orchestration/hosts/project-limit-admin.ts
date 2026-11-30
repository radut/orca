import type { OrcaRuntimeService } from '../../orca-runtime'
import type { RpcContext } from '../../rpc/core'
import { OrchestrationError } from '../orchestration-error'
import { hostRepoKey } from '../db/hosts/host-repo-store'
import { listProjectLimits, writeProjectLimit } from '../db/hosts/host-work-needs-store'
import type { ProjectLimitSetParams } from '../../../../shared/rpc-contract/orchestration/orchestration-host-registry-params'
import { projectWorkerCount } from './project-worker-limit'

type SetParams = ReturnType<typeof ProjectLimitSetParams.parse>

export type ProjectLimitStatus = { projectKey: string; maxWorkers: number; running: number }

/** Sets (or with null removes) a project's cap on workers at once, outside agent sessions. */
export function setProjectLimit(
  runtime: OrcaRuntimeService,
  params: SetParams,
  ctx: Pick<RpcContext, 'orchestrationCaller'>
): ProjectLimitStatus | { projectKey: string; removed: true } {
  if (ctx.orchestrationCaller?.kind === 'peer') {
    throw new OrchestrationError('forbidden', 'A paired Orca cannot change this Orca’s limits.')
  }
  const db = runtime.getOrchestrationDb()
  const projectKey = hostRepoKey(params.repo)
  writeProjectLimit(db, projectKey, params.maxWorkers)
  return params.maxWorkers === null
    ? { projectKey, removed: true }
    : { projectKey, maxWorkers: params.maxWorkers, running: projectWorkerCount(db, projectKey) }
}

/** Every project limit with the workers it counts now. */
export function listProjectLimitStatus(runtime: OrcaRuntimeService): {
  projects: ProjectLimitStatus[]
} {
  const db = runtime.getOrchestrationDb()
  return {
    projects: listProjectLimits(db).map((limit) => ({
      ...limit,
      running: projectWorkerCount(db, limit.projectKey)
    }))
  }
}
