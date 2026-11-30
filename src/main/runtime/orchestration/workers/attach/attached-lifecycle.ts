import type { OrcaRuntimeService } from '../../../orca-runtime'
import { removeReviewerSnapshot } from './reviewer-snapshot'
import {
  getWorkerAttachment,
  listWorkerAttachments
} from '../../db/worker-dispatch/worker-attachment-store'
import { onWorkerSettled } from '../../db/worker-dispatch/worker-settle-observers'
import { WORKER_SETTLED_STATES } from '../../terminal-authority/release/worker-terminal-ownership'

let installed = false

/**
 * Attached agents' lifecycle on the host that runs them (arch §10): when a worker ends, the agents
 * attached to it without --keep are stopped with it; when a reviewer ends, its snapshot worktree is
 * removed. A stop of the worker (worker-stop) already takes them through the helpers' stop path.
 */
export function installAttachedLifecycle(runtime: OrcaRuntimeService): void {
  if (installed) {
    return
  }
  installed = true
  onWorkerSettled((dispatchId) => {
    const db = runtime.getOrchestrationDb()
    const own = getWorkerAttachment(db, dispatchId)
    if (own?.snapshotPath && own.snapshotSourcePath && own.snapshotRef && own.snapshotCommit) {
      void removeReviewerSnapshot(runtime, {
        commit: own.snapshotCommit,
        path: own.snapshotPath,
        workspaceId: own.snapshotWorkspaceId ?? '',
        sourcePath: own.snapshotSourcePath,
        ref: own.snapshotRef
      })
    }
    const running = listWorkerAttachments(db, dispatchId).filter((a) => {
      const state = db.getWorkerDispatch(a.dispatchId)?.state
      return !a.keep && state !== undefined && !WORKER_SETTLED_STATES.includes(state)
    })
    if (running.length === 0) {
      return
    }
    void import('../../../rpc/methods/orchestration/worker/worker-stop').then(
      async ({ stopWorkerAndHelpers }) => {
        for (const attached of running) {
          await stopWorkerAndHelpers(runtime, attached.dispatchId, undefined).catch(
            (error: unknown) =>
              console.warn('[orchestration] stopping an attached agent failed', attached, error)
          )
        }
      }
    )
  })
}
