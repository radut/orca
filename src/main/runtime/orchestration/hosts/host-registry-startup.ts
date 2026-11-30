import type { OrcaRuntimeService } from '../../orca-runtime'
import { reconcileJobs } from './host-job'
import { installHostLivenessHooks } from './host-liveness-hooks'
import { reconcilePools } from './pools/host-pool-startup'

/** At coordinator startup: liveness learns the registry's hosts, open jobs are followed again and
 *  pool members left mid-step are carried on. */
export async function reconcileHostRegistry(runtime: OrcaRuntimeService): Promise<void> {
  installHostLivenessHooks(runtime)
  await Promise.all([reconcileJobs(runtime), reconcilePools(runtime)])
}
