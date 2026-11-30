import type { OrcaRuntimeService } from '../../orca-runtime'
import { getRuntimeEnvironmentRegistryRoot } from '../../../ipc/runtime-environments/catalog/runtime-environment-registry-root'
import { WorkerPoolScheduler } from './worker-pool-scheduler'

let scheduler: WorkerPoolScheduler | null = null

/** One sweep loop per process; it reads the pools file each sweep, so it costs nothing without pools. */
export function startWorkerPoolScheduler(runtime: OrcaRuntimeService): void {
  scheduler ??= new WorkerPoolScheduler(runtime, getRuntimeEnvironmentRegistryRoot)
  scheduler.start()
}
