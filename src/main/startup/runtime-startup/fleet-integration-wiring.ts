import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import { hostAccountIdentities } from '../../runtime/agent-session/environment/host-account-identities'
import { installLocalAccountIdentities } from '../../runtime/orchestration/hosts/host-logins'
import { hostTrustTier } from '../../runtime/orchestration/hosts/host-settings-update'
import { installWorkerAccountTrust } from '../../runtime/orchestration/worker-accounts/worker-account-trust'
import { revokeRelayTokensOfDispatch } from '../../runtime/orchestration/worker-accounts/worker-account-limit-switch'
import { onWorkerSuperseded } from '../../runtime/rpc/methods/orchestration/worker/move/worker-superseded-hooks'

/** Connects the fleet pieces that live apart: the host registry's trust feeds account handouts,
 *  this coordinator's own logins feed placement's one-login-per-host check, and a worker replaced
 *  by a move loses the relay tokens it was given. */
export function wireFleetPieces(runtime: OrcaRuntimeService): void {
  installWorkerAccountTrust((environmentId, peerFingerprint) =>
    hostTrustTier(runtime, environmentId, peerFingerprint)
  )
  installLocalAccountIdentities(async () =>
    hostAccountIdentities(await runtime.getAccountsSnapshot())
  )
  onWorkerSuperseded((db, worker) => {
    revokeRelayTokensOfDispatch(db, worker.conversationId, worker.dispatchId)
  })
}
