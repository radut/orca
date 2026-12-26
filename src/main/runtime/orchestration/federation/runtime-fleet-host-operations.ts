import type { WorkerTargetPick, WorkerTargetRequest } from '../hosts/host-target-pick'
import {
  runtimeFederationLeases,
  stopRuntimeFederationLeases
} from './lease/runtime-federation-leases'
import { RuntimeOrchestrationDatabaseAccess } from '../db/runtime-orchestration-database-access'

export abstract class RuntimeFleetHostOperations extends RuntimeOrchestrationDatabaseAccess {
  /** Leases on the paired servers that run this Orca's work: list, subscribe to lost/restarted, resolve. */
  getFederationLeases() {
    return runtimeFederationLeases(this, () => this.orchestrationEnvironmentTransport)
  }

  /** Where a worker may be (re)started, best first, by the host registry's placement filters. */
  async pickWorkerTarget(request: WorkerTargetRequest): Promise<WorkerTargetPick> {
    const { pickWorkerTarget } = await import('../hosts/host-target-pick')
    return pickWorkerTarget(this, request)
  }

  /** The model relay address a paired host should use, for the pairing it was given to. */
  async relayUrlFor(environmentId: string, peerFingerprint: string): Promise<string | null> {
    const [{ relayUrlFor }, server] = await Promise.all([
      import('../hosts/relay/relay-host-address'),
      this.resolveOrchestrationWorkerServer(environmentId)
    ])
    return relayUrlFor(
      this.getOrchestrationDb(),
      environmentId,
      peerFingerprint,
      server.peerFingerprint
    )
  }

  /** Issues or renews the host's relay client certificate (trust above none only). */
  async ensureRelayClientCert(environmentId: string) {
    const { ensureRelayClientCert } = await import('../hosts/relay/relay-client-issuer')
    return ensureRelayClientCert(this, environmentId)
  }

  override stopOrchestrationFederationRelay(): void {
    super.stopOrchestrationFederationRelay()
    // Liveness leases stop with the relay, also on a coordinator whose peer-mail relay never started.
    stopRuntimeFederationLeases(this)
  }
}
