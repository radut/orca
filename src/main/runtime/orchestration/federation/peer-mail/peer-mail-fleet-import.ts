import type { OrcaRuntimeService } from '../../../orca-runtime'
import type { OrchestrationDb } from '../../db/orchestration-db'
import { importRemoteOwnedItem } from '../../db/remote-owned/remote-owned-import'
import { remoteServerPin, getRemoteRunLink } from '../../db/remote-owned/remote-run-links'
import { pullRemoteTurnAfterMail } from '../../../rpc/methods/orchestration/worker/move/remote-turn-pull'
import { afterWorkerItemImported } from '../../worker-accounts/worker-account-limit-switch'
import { runTransferHomeRequest } from '../../transfer/worker-transfer-home-request'
import { relayTeammateMail } from '../remote-owned/teammate-mail-relay'

type RemoteRunItem = Parameters<typeof importRemoteOwnedItem>[2] &
  Parameters<typeof afterWorkerItemImported>[2] & { kind?: string }
type ImportedRemoteRunMail = Extract<
  NonNullable<ReturnType<typeof importRemoteOwnedItem>>,
  { to: string }
>

/** Imports an item a Run this Orca coordinates there owns; then fetches a moved worker's turn,
 *  settles the account of a worker it reports on, runs a transfer it asks for and delivers its mail
 *  to a teammate. Only mail addressed to a handle here is returned. */
export async function importRemoteRunItem(
  runtime: OrcaRuntimeService,
  db: OrchestrationDb,
  environmentId: string,
  item: RemoteRunItem
): Promise<ImportedRemoteRunMail | undefined> {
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
    const link = getRemoteRunLink(db, item.conversationId)
    if (link) {
      relayTeammateMail(runtime, db, link.environment_id)
    }
  }
  return imported && 'to' in imported ? imported : undefined
}
