import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import { wireWorkerJoin } from '../../runtime/orchestration/worker-join/worker-join-wiring'
import { hostAccountIdentities } from '../../runtime/agent-session/environment/host-account-identities'
import { installLocalAccountIdentities } from '../../runtime/orchestration/hosts/host-logins'
import { getClaudeProfileRouter } from '../../claude-accounts/profiles/routing/claude-profile-installed-router'
import { hostTrustTier } from '../../runtime/orchestration/hosts/host-settings-update'
import {
  installHostLiveness,
  installHostPairing,
  installWorkerAccountTrust
} from '../../runtime/orchestration/worker-accounts/worker-account-trust'
import { isServerUsable } from '../../runtime/orchestration/federation/lease/runtime-federation-leases'
import {
  bindRelayLaunchBranchForDispatch,
  revokeRelayTokensOfDispatch
} from '../../runtime/orchestration/worker-accounts/worker-account-limit-switch'
import {
  installRelayHostPreparation,
  issueRelayJobToken,
  revokeRelayJobToken
} from '../../model-relay/model-relay-runtime'
import {
  installRelayGitCheckout,
  installRelayHostDispatches
} from '../../model-relay/model-relay-host-git'
import {
  hostPairedUnder,
  installRestoringHostWork,
  relayGitCheckoutFor,
  relayHostDispatches
} from '../../runtime/orchestration/hosts/relay/relay-git-mapping'
import { installJobRelayTokens } from '../../runtime/orchestration/hosts/relay/relay-job-env'
import { applyRelayGitToHostProcess } from '../../runtime/orchestration/hosts/relay/relay-host-tool-config'
import { readServerLease } from '../../runtime/orchestration/db/federation/federation-lease-store'
import { installRelayClientMaterial } from '../../model-relay/model-relay-host-forwarder'
import { relayClientMaterial } from '../../runtime/orchestration/hosts/relay/relay-client-store'
import { drainingHostIds } from '../../runtime/orchestration/db/hosts/host-drain-store'
import { installFleetEventRecorder } from '../../runtime/orchestration/fleet-dashboard/fleet-event-recorder'
import { installMemberArchiveCheck } from '../../runtime/orchestration/hosts/pools/host-pool-admin'
import { readHostTaskRepo } from '../../runtime/orchestration/db/hosts/host-repo-store'
import { getRemoteDispatch } from '../../runtime/orchestration/db/remote-owned/remote-dispatch-records'
import {
  memberWorkArchived,
  restoringTasksOnHost
} from '../../runtime/rpc/methods/orchestration/worker/move/host-move-work'
import {
  onWorkerPlacedByMove,
  onWorkerSuperseded
} from '../../runtime/rpc/methods/orchestration/worker/move/worker-superseded-hooks'

/** Connects the fleet pieces that live apart: the host registry's trust feeds account handouts,
 *  this coordinator's own logins feed placement's one-login-per-host check, and a worker replaced
 *  by a move loses the relay tokens it was given, and the relay is prepared per host (coordinator)
 *  and fed its client material (host). */
export function wireFleetPieces(runtime: OrcaRuntimeService): void {
  // A coordinator's review policy switches a worker workspace's automatic review on or off.
  void import('../../ai-review/ai-review-worker-auto-review')
    .then(({ installAiReviewWorkerAutoReview }) => installAiReviewWorkerAutoReview(runtime))
    .catch(() => console.warn('[ai-review] worker auto-review could not be wired'))
  installWorkerAccountTrust((environmentId, peerFingerprint) =>
    hostTrustTier(runtime, environmentId, peerFingerprint)
  )
  installLocalAccountIdentities(async () =>
    hostAccountIdentities(
      await runtime.parts.host.accounts.getSnapshot(),
      () => getClaudeProfileRouter()?.systemDefaultLogin(5_000)?.email
    )
  )
  onWorkerSuperseded((db, worker) => {
    revokeRelayTokensOfDispatch(db, worker.conversationId, worker.dispatchId)
  })
  // A worker a move placed may push only its own branch through the relay.
  onWorkerPlacedByMove((db, worker) => {
    if (worker.branch) {
      bindRelayLaunchBranchForDispatch(db, worker.conversationId, worker.dispatchId, worker.branch)
    }
  })
  // Coordinator: a host is handed the relay only with its client certificate current and its address.
  installRelayHostPreparation(async (environmentId, peerFingerprint) => {
    const cert = await runtime.parts.orchestration.ensureRelayClientCert(environmentId)
    if (!cert.ok) {
      return { refused: cert.reason }
    }
    const relayUrl = await runtime.parts.orchestration.relayUrlFor(environmentId, peerFingerprint)
    return relayUrl ? { relayUrl } : { refused: 'No relay address for this host.' }
  })
  // The relay refuses, on every request, a host the lease says left or was lost.
  installHostLiveness((environmentId) => isServerUsable(runtime, environmentId))
  // Relay git: scope only from the coordinator checkout the owner linked, and the host's own work.
  installRelayGitCheckout((environmentId, hostRepo) =>
    Promise.resolve(
      relayGitCheckoutFor(runtime.parts.orchestration.getOrchestrationDb(), environmentId, hostRepo)
    )
  )
  installRelayHostDispatches((environmentId) => relayHostDispatches(runtime, environmentId))
  // Per-request pairing check: one lease row, not the whole lease list.
  installHostPairing((environmentId, peerFingerprint) =>
    hostPairedUnder(
      (id) => readServerLease(runtime.parts.orchestration.getOrchestrationDb(), id)?.state,
      environmentId,
      peerFingerprint
    )
  )
  // The Fleet dashboard's log listens to liveness, moves, pools and placement; drains carry on.
  installFleetEventRecorder(runtime)
  resumeDrainsAfterRestart(runtime)
  // A pool member is destroyed only once its live work's newest turn is saved here.
  installMemberArchiveCheck((environmentId) => memberWorkArchived(runtime, environmentId))
  // Work being restored onto a host fetches its Task's repo, as recorded on the host it came from.
  installRestoringHostWork(async (environmentId) => {
    const db = runtime.parts.orchestration.getOrchestrationDb()
    return restoringTasksOnHost(runtime, environmentId).flatMap(({ taskId, sourceDispatchId }) => {
      const source = getRemoteDispatch(db, sourceDispatchId)?.environment_id
      const repo = source ? readHostTaskRepo(db, taskId, source) : null
      return repo ? [repo] : []
    })
  })
  installJobRelayTokens({
    issue: (params) => issueRelayJobToken(params),
    revoke: (jobId) => {
      revokeRelayJobToken(jobId)
    }
  })
  // Host: its forwarder reads the client material a coordinator set at join, and Orca's own git
  // runner goes through the relay once that is set.
  installRelayClientMaterial(() => relayClientMaterial())
  void applyRelayGitToHostProcess().catch(() => false)
  // Machines that joined with a link dial in; this one may itself be such a worker.
  wireWorkerJoin(runtime)
}

/** Loads the move path only when a drain was left running. */
function resumeDrainsAfterRestart(runtime: OrcaRuntimeService): void {
  try {
    if (drainingHostIds(runtime.parts.orchestration.getOrchestrationDb()).size === 0) {
      return
    }
  } catch {
    return
  }
  void import('../../runtime/orchestration/fleet-dashboard/fleet-drain-runner')
    .then(({ resumeHostDrains }) => resumeHostDrains(runtime))
    .catch((error: unknown) => console.warn('[fleet] could not resume host drains', error))
}
