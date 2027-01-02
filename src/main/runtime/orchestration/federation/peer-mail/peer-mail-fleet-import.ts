import type { OrcaRuntimeService } from '../../../orca-runtime'
import type { OrchestrationDb } from '../../db/orchestration-db'
import { importRemoteOwnedItem } from '../../db/remote-owned/remote-owned-import'
import { remoteServerPin } from '../../db/remote-owned/remote-run-links'
import { pullRemoteTurnAfterMail } from '../../../rpc/methods/orchestration/worker/move/remote-turn-pull'
import { afterWorkerItemImported } from '../../worker-accounts/worker-account-limit-switch'
import { runTransferHomeRequest } from '../../transfer/worker-transfer-home-request'

type RemoteRunItem = Parameters<typeof importRemoteOwnedItem>[2] &
  Parameters<typeof afterWorkerItemImported>[2] & { kind?: string }

/** Imports an item a Run this Orca coordinates there owns; then fetches a moved worker's turn,
 *  settles the account of a worker it reports on, and runs a transfer it asks for. */
export async function importRemoteRunItem(
  runtime: OrcaRuntimeService,
  db: OrchestrationDb,
  environmentId: string,
  item: RemoteRunItem
): Promise<ReturnType<typeof importRemoteOwnedItem>> {
  const [server, { deletedCoordinatorChat }] = await Promise.all([
    runtime.parts.orchestration.resolveOrchestrationWorkerServer(environmentId),
    import('../../../rpc/methods/orchestration/messaging/deleted-coordinator-chat')
  ])
  const imported = importRemoteOwnedItem(db, remoteServerPin(server), item, {
    name: server.name,
    notify: (handle, type) => runtime.parts.mail.notifyMessageArrived(handle, type),
    deletedChat: deletedCoordinatorChat
  })
  pullRemoteTurnAfterMail(runtime, item.conversationId, item.payload)
  if (imported) {
    afterWorkerItemImported(runtime, db, item)
    void runTransferHomeRequest(runtime, db, item)
  }
  return imported
}
