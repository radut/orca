import type { OrcaRuntimeService } from '../../orca-runtime'
import type { HostSelector } from '../../../../shared/orchestration/hosts/host-selector'
import { OrchestrationError } from '../orchestration-error'
import { selectorOnDemandPool } from '../worker-join/pool-manager/on-demand-pool-placement'
import { activePoolMembers } from '../worker-join/joined-worker-store'
import { isConnected } from '../worker-join/pool-manager/pool-pod-members'
import { isPoolManagerHost } from '../worker-join/pool-manager/pool-manager-hosts'

/**
 * A job on an on-demand pool needs a member that has its worktree: a pod the pool makes for it
 * starts without one, so asking for a pod would only wait out the queue. Refuses at once when no
 * connected member has the worktree.
 */
export async function refuseUnseededPoolJob(
  runtime: Pick<OrcaRuntimeService, 'parts'>,
  selector: HostSelector,
  worktree: string,
  hasWorktree: (environmentId: string) => Promise<boolean>
): Promise<void> {
  const pool = selectorOnDemandPool(runtime, selector)
  if (!pool) {
    return
  }
  const db = runtime.parts.orchestration.getOrchestrationDb()
  const members = activePoolMembers(db, pool.name).filter(
    (w) => !isPoolManagerHost(db, w.environmentId) && isConnected(w)
  )
  const found = await Promise.all(members.map((w) => hasWorktree(w.environmentId)))
  if (found.some(Boolean)) {
    return
  }
  throw new OrchestrationError(
    'placement_refused',
    `No connected member of pool ${pool.name} has worktree ${worktree}, and a pod the pool starts ` +
      'begins without it. Create the worktree on a member first (orca worktree create --environment ' +
      '<member> ...), or run the job with --with <dispatch> in a worker that has it. No effects were applied.',
    { effectsApplied: false }
  )
}
