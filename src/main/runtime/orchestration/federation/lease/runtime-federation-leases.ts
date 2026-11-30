import type { OrchestrationDb } from '../../db/orchestration-db'
import type { OrchestrationEnvironmentTransport } from '../environment-transport'
import { commandEvidenceProvider } from './federation-lease-evidence'
import { evidenceNamePattern } from './federation-lease-providers'
import { FederationLeaseMonitor } from './federation-lease-monitor'
import { federationLeaseConfig } from './federation-lease-probe'

type LeaseRuntime = {
  getOrchestrationDb(): OrchestrationDb
}

const monitors = new WeakMap<LeaseRuntime, FederationLeaseMonitor>()

/** The runtime's one lease monitor, made on first use. */
export function runtimeFederationLeases(
  runtime: LeaseRuntime,
  transport: () => OrchestrationEnvironmentTransport | null | undefined
): FederationLeaseMonitor {
  let monitor = monitors.get(runtime)
  if (!monitor) {
    monitor = new FederationLeaseMonitor({
      db: () => runtime.getOrchestrationDb(),
      transport: () => transport() ?? null,
      evidence: commandEvidenceProvider(),
      evidenceNames: evidenceNamePattern(),
      config: federationLeaseConfig()
    })
    monitors.set(runtime, monitor)
  }
  return monitor
}

export function stopRuntimeFederationLeases(runtime: LeaseRuntime): void {
  monitors.get(runtime)?.stop()
}

/** Adds each listed worker's lease, when it runs on a paired server, so lists show suspect/lost/restarted. */
export function withDispatchLeases<T extends { workers: readonly { dispatchId: string }[] }>(
  monitor: Pick<FederationLeaseMonitor, 'getDispatchLease'>,
  page: T
): T {
  return {
    ...page,
    workers: page.workers.map((worker) => {
      const lease = monitor.getDispatchLease(worker.dispatchId)
      return lease
        ? {
            ...worker,
            lease: {
              state: lease.state,
              lastSeenAt: lease.lastSeenAt,
              reason: lease.reason,
              resolution: lease.resolution?.kind ?? null
            }
          }
        : worker
    })
  }
}
