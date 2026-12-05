import type { OrcaRuntimeService } from '../../../orca-runtime'
import type { OrchestrationDb } from '../../db/orchestration-db'
import { pullRemoteTurnAfterMail } from '../../../rpc/methods/orchestration/worker/move/remote-turn-pull'
import { afterWorkerItemImported } from '../../worker-accounts/worker-account-limit-switch'

/** After a pulled Run item: fetch a moved worker's turn, and settle the account of a worker it reports on. */
export function afterRemoteItemImported(
  runtime: OrcaRuntimeService,
  db: OrchestrationDb,
  item: Parameters<typeof afterWorkerItemImported>[2],
  imported: boolean
): void {
  pullRemoteTurnAfterMail(runtime, item.conversationId, item.payload)
  if (imported) {
    afterWorkerItemImported(runtime, db, item)
  }
}
