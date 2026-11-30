import type { OrchestrationDb } from '../db/orchestration-db'
import { countHostLoads } from '../db/hosts/host-load'
import { getStoredHost, recordHostFacts } from '../db/hosts/host-registry-store'
import {
  COORDINATOR_HOST_ID,
  defaultHostSettings,
  type HostFacts
} from '../../../../shared/orchestration/hosts/host-registry-contract'
import type { PlacementCandidate } from '../../../../shared/orchestration/hosts/host-placement'
import { readHostLeaseStates } from './host-lease-states'
import { hostFactsAreFresh, probeHostFacts, type HostFactsRuntime } from './host-facts'

export type HostRegistryRuntime = HostFactsRuntime & {
  getOrchestrationDb(): OrchestrationDb
  listOrchestrationWorkerServers(): Promise<readonly { environmentId: string; name: string }[]>
}

/** never: the stored facts only; stale: ask hosts whose facts are old; always: ask every host. */
export type FactsRefresh = 'never' | 'stale' | 'always'

function coordinatorFacts(): HostFacts {
  return {
    os: process.platform,
    appVersion: null,
    machineName: null,
    installationId: null,
    agents: null,
    observedAt: new Date().toISOString()
  }
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** Asks one host about itself and records it; the error text when it does not answer. */
async function refreshFacts(
  runtime: HostRegistryRuntime,
  environmentId: string
): Promise<string | null> {
  try {
    const facts = await probeHostFacts(runtime, environmentId)
    const { identityChanged } = recordHostFacts(runtime.getOrchestrationDb(), environmentId, facts)
    if (identityChanged) {
      console.warn(
        `[orchestration] Host ${environmentId} reports another installation; its trust is now none.`
      )
    }
    return null
  } catch (error) {
    return errorText(error)
  }
}

/**
 * The one answer to "what is this host": every paired server plus this coordinator, with the
 * owner's settings, the host's last facts, its lease state read live, and the work it runs now.
 * Hosts liveness does not see as live are never asked, so a sleeping host is not woken by a list.
 */
export async function listRegisteredHosts(
  runtime: HostRegistryRuntime,
  refresh: FactsRefresh
): Promise<PlacementCandidate[]> {
  const servers = await runtime.listOrchestrationWorkerServers()
  const leases = readHostLeaseStates(runtime)
  const db = runtime.getOrchestrationDb()
  const nowMs = Date.now()
  const probeErrors = new Map(
    await Promise.all(
      servers.map(async ({ environmentId }) => {
        const lease = leases.get(environmentId) ?? null
        const stored = getStoredHost(db, environmentId)
        const ask =
          (lease === null || lease === 'live') &&
          (refresh === 'always' ||
            (refresh === 'stale' && !hostFactsAreFresh(stored?.facts ?? null, nowMs)))
        return [environmentId, ask ? await refreshFacts(runtime, environmentId) : null] as const
      })
    )
  )
  const loads = countHostLoads(db, [COORDINATOR_HOST_ID, ...servers.map((s) => s.environmentId)])
  const entries = [{ environmentId: COORDINATOR_HOST_ID, name: COORDINATOR_HOST_ID }, ...servers]
  return entries.map(({ environmentId, name }) => {
    const stored = getStoredHost(db, environmentId)
    const settings = stored ?? defaultHostSettings(environmentId)
    return {
      hostClass: settings.hostClass,
      accepts: settings.accepts,
      trust: settings.trust,
      labels: settings.labels,
      maxWorkers: settings.maxWorkers,
      environmentId,
      name,
      facts: environmentId === COORDINATOR_HOST_ID ? coordinatorFacts() : (stored?.facts ?? null),
      leaseState: leases.get(environmentId) ?? null,
      load: loads.get(environmentId) ?? 0,
      identityChangedAt: stored?.identityChangedAt ?? null,
      probeError: probeErrors.get(environmentId) ?? null
    }
  })
}
