import type { OrchestrationDb } from './orchestration-db'
import { constructOrchestrationDb } from './orchestration-db-class'
import { reviewerCloneSourceWorktree } from './worker-dispatch/worker-attachment-store'
import { installRecordedReviewCloneSources } from '../../../agent-launch/trust/review-clone-trust-source'

/** Opens the runtime's orchestration database; reviewer clones then carry their worker's folder trust. */
export function openRuntimeOrchestrationDb(dbPath: string): OrchestrationDb {
  const db = constructOrchestrationDb(dbPath)
  installRecordedReviewCloneSources((folderId) => reviewerCloneSourceWorktree(db, folderId))
  return db
}
