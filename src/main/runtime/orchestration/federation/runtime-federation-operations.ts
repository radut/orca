import type {
  OrchestrationEnvironmentCallOptions,
  OrchestrationWorkerServer
} from './environment-transport'
import type { RuntimeOrchestrationEnvelope } from '../../../../shared/remote-runtime/rpc/runtime-rpc-envelope'
import type { WorkerTargetPick, WorkerTargetRequest } from '../hosts/host-target-pick'
import {
  runtimeFederationLeases,
  stopRuntimeFederationLeases
} from './lease/runtime-federation-leases'
import { OrcaRuntimeWithHasExactPersistedTerminalSurfaceIdentity } from '../../workspaces/persisted-surfaces/has-exact-persisted-terminal-surface-identity'

export abstract class RuntimeFederationOperations extends OrcaRuntimeWithHasExactPersistedTerminalSurfaceIdentity {
  async resolveOrchestrationWorkerServer(selector: string): Promise<OrchestrationWorkerServer> {
    return await this.orchestrationFederation.resolveWorkerServer(selector)
  }

  /** Leases on the paired servers that run this Orca's work: list, subscribe to lost/restarted, resolve. */
  getFederationLeases() {
    return runtimeFederationLeases(this, () => this.orchestrationEnvironmentTransport)
  }

  /** Every server paired to this host; none in a runtime that can't dial servers. */
  listOrchestrationWorkerServers(): Promise<readonly { environmentId: string; name: string }[]> {
    return this.orchestrationFederation.listWorkerServers()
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

  callOrchestrationWorkerServer(
    selector: string,
    method: string,
    params: unknown,
    timeoutMs?: number,
    envelope?: RuntimeOrchestrationEnvelope,
    internal?: OrchestrationEnvironmentCallOptions
  ): Promise<unknown> {
    return this.orchestrationFederation.callWorkerServer(
      selector,
      method,
      params,
      timeoutMs,
      envelope,
      internal
    )
  }

  syncOrchestrationFederation(runId?: string): Promise<void> {
    return this.orchestrationFederation.sync(runId)
  }

  async syncOrchestrationFederatedDispatch(dispatchId: string): Promise<void> {
    await this.orchestrationFederation.syncDispatch(dispatchId)
  }

  syncOrchestrationFederatedDispatchAfterCurrent(dispatchId: string): Promise<void> {
    return this.orchestrationFederation.syncDispatchAfterCurrent(dispatchId)
  }

  ensureOrchestrationFederationRelay(runId?: string, options?: { keepAwake?: boolean }): void {
    this.orchestrationFederation.ensureRelay(runId, options)
  }

  stopOrchestrationFederationRelay(): void {
    this.orchestrationFederation.stopRelay()
    // Liveness leases stop with the relay, also on a coordinator whose peer-mail relay never started.
    stopRuntimeFederationLeases(this)
  }
}
