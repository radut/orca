import type { HostFacts } from '../../../../shared/orchestration/hosts/host-registry-contract'
import type { HostResources } from '../../../../shared/orchestration/hosts/host-resources-contract'

export type HostFactsRuntime = {
  callOrchestrationWorkerServer(
    selector: string,
    method: string,
    params: unknown,
    timeoutMs?: number
  ): Promise<unknown>
}

// A host that cannot answer this fast is no place for new work right now.
const FACTS_TIMEOUT_MS = 5_000
/** Facts older than this are asked again before a placement reads them. */
export const HOST_FACTS_MAX_AGE_MS = 10 * 60_000

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function stringOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null
}

function finiteOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
}

/** The host's reported capacity, or null when it sent none or a malformed one (never trusted). */
export function parseHostResources(value: unknown): HostResources | null {
  if (!isRecord(value)) {
    return null
  }
  const ramTotalMib = finiteOrNull(value.ramTotalMib)
  const ramAvailableMib = finiteOrNull(value.ramAvailableMib)
  const cpuCount = finiteOrNull(value.cpuCount)
  if (ramTotalMib === null || ramAvailableMib === null || cpuCount === null || ramTotalMib === 0) {
    return null
  }
  return {
    ramTotalMib,
    ramAvailableMib: Math.min(ramAvailableMib, ramTotalMib),
    cpuCount,
    load1: finiteOrNull(value.load1),
    diskFreeMib: finiteOrNull(value.diskFreeMib),
    pnpmStore: value.pnpmStore === true
  }
}

async function readAgents(runtime: HostFactsRuntime, environmentId: string) {
  try {
    const agents = await runtime.parts.orchestration.callOrchestrationWorkerServer(
      environmentId,
      'preflight.detectAgents',
      {},
      FACTS_TIMEOUT_MS
    )
    return Array.isArray(agents) ? agents.filter((a): a is string => typeof a === 'string') : null
  } catch {
    // An older host or one that cannot detect: unknown, never "none installed".
    return null
  }
}

/** Asks a paired host about itself; throws when it does not answer. */
export async function probeHostFacts(
  runtime: HostFactsRuntime,
  environmentId: string,
  now: () => Date = () => new Date()
): Promise<HostFacts> {
  const status = await runtime.parts.orchestration.callOrchestrationWorkerServer(
    environmentId,
    'status.get',
    undefined,
    FACTS_TIMEOUT_MS
  )
  const record = isRecord(status) ? status : {}
  const descriptor = isRecord(record.hostDescriptor) ? record.hostDescriptor : {}
  return {
    os: stringOrNull(record.hostPlatform),
    appVersion: stringOrNull(record.appVersion),
    machineName: stringOrNull(record.machineName),
    installationId: stringOrNull(descriptor.installationId),
    agents: await readAgents(runtime, environmentId),
    resources: parseHostResources(record.hostResources),
    observedAt: now().toISOString()
  }
}

/** Facts a resource check reads are this recent at most (free RAM moves fast). */
export const HOST_RESOURCES_MAX_AGE_MS = 30_000

export function hostFactsAreFresh(
  facts: HostFacts | null,
  nowMs: number,
  maxAgeMs: number = HOST_FACTS_MAX_AGE_MS
): boolean {
  return !!facts && nowMs - Date.parse(facts.observedAt) < maxAgeMs
}
