import type { OrcaRuntimeService } from '../../orca-runtime'
import { reconcileJobs } from './host-job'
import { installHostLivenessHooks } from './host-liveness-hooks'
import { reconcilePools } from './pools/host-pool-startup'
import { armRelayCertRenewal } from './relay/relay-client-issuer'
import { installAttachedLifecycle } from '../workers/attach/attached-lifecycle'

/** At coordinator startup: liveness learns the registry's hosts, open jobs are followed again,
 *  pool members left mid-step are carried on and relay certificates are renewed when due. */
export async function reconcileHostRegistry(runtime: OrcaRuntimeService): Promise<void> {
  installHostLivenessHooks(runtime)
  installAttachedLifecycle(runtime)
  armRelayCertRenewal(runtime)
  await Promise.all([reconcileJobs(runtime), reconcilePools(runtime)])
}
