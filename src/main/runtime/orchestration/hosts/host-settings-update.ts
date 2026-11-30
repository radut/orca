import type { OrcaRuntimeService } from '../../orca-runtime'
import type { RpcContext } from '../../rpc/core'
import { OrchestrationError } from '../orchestration-error'
import { isPersonCaller } from '../../rpc/methods/orchestration/access/worker-approval-access'
import { hostSettings, writeHostSettings } from '../db/hosts/host-registry-store'
import { readResourcePolicy, writeResourcePolicy } from '../db/hosts/host-work-needs-store'
import type { HostResourcePolicy } from '../../../../shared/orchestration/hosts/host-resources-contract'
import {
  COORDINATOR_HOST_ID,
  HOST_TRUST_TIERS,
  type HostSettings,
  type HostTrustTier
} from '../../../../shared/orchestration/hosts/host-registry-contract'
import type { HostSetParams } from '../../../../shared/rpc-contract/orchestration/orchestration-host-registry-params'

type SetParams = ReturnType<typeof HostSetParams.parse>

function rank(tier: HostTrustTier): number {
  return HOST_TRUST_TIERS.length - HOST_TRUST_TIERS.indexOf(tier)
}

/** The host's environment ID and pairing: `local` for this coordinator, else the paired server. */
async function resolveHost(
  runtime: OrcaRuntimeService,
  host: string
): Promise<{ environmentId: string; peerFingerprint: string | null }> {
  if (host === COORDINATOR_HOST_ID) {
    return { environmentId: host, peerFingerprint: null }
  }
  const server = await runtime.resolveOrchestrationWorkerServer(host)
  return { environmentId: server.environmentId, peerFingerprint: server.peerFingerprint }
}

/** A cap above the old one or removed, or a reserve or floor below the old one (a default counts
 *  as its smallest value: 1.5 GiB of RAM, 4 GiB of disk). */
function loosensResources(before: HostResourcePolicy, after: HostResourcePolicy): boolean {
  const cap = (b: number | null, a: number | null) => b !== null && (a === null || a > b)
  const floor = (b: number | null, a: number | null, byDefault: number) =>
    (a ?? byDefault) < (b ?? byDefault)
  return (
    cap(before.workerRamMib, after.workerRamMib) ||
    cap(before.workerCpu, after.workerCpu) ||
    floor(before.ramReserveMib, after.ramReserveMib, 1536) ||
    floor(before.diskFloorMib, after.diskFloorMib, 4096)
  )
}

/**
 * The owner's settings for a host. Labels, class, weight and cap may come from any caller on this
 * Orca; raising trust is the owner's own act, so an agent session or a paired Orca can only lower it.
 */
export async function updateHostSettings(
  runtime: OrcaRuntimeService,
  params: SetParams,
  ctx: Pick<RpcContext, 'caller' | 'orchestrationCaller' | 'clientKind' | 'clientCapabilities'>
): Promise<{ environmentId: string; settings: HostSettings; resourcePolicy: HostResourcePolicy }> {
  if (ctx.orchestrationCaller?.kind === 'peer') {
    throw new OrchestrationError('forbidden', 'A paired Orca cannot change this Orca’s hosts.')
  }
  const { environmentId, peerFingerprint } = await resolveHost(runtime, params.host)
  const db = runtime.getOrchestrationDb()
  const current = hostSettings(db, environmentId, peerFingerprint)
  if (params.trust && rank(params.trust) > rank(current.trust) && !isPersonCaller(ctx)) {
    throw new OrchestrationError(
      'forbidden',
      `Raising ${params.host}’s trust to ${params.trust} is done by a person in the Orca app or on a paired phone, not from the CLI or an agent. No effects were applied.`,
      { effectsApplied: false }
    )
  }
  if (params.accepts && params.accepts.length === 0) {
    throw new OrchestrationError('invalid_argument', '--accepts needs light, heavy or both.')
  }
  const labels = Object.fromEntries(
    Object.entries({ ...current.labels, ...params.labels }).filter(
      ([key]) => !(params.unlabel ?? []).includes(key)
    )
  )
  const settings: HostSettings = {
    hostClass: params.hostClass ?? current.hostClass,
    accepts: params.accepts ? [...new Set(params.accepts)] : current.accepts,
    trust: params.trust ?? current.trust,
    labels,
    maxWorkers: params.maxWorkers === undefined ? current.maxWorkers : params.maxWorkers
  }
  const stored = readResourcePolicy(db, environmentId)
  const resourcePolicy: HostResourcePolicy = {
    ramReserveMib: params.ramReserveMib === undefined ? stored.ramReserveMib : params.ramReserveMib,
    diskFloorMib: params.diskFloorMib === undefined ? stored.diskFloorMib : params.diskFloorMib,
    workerRamMib: params.workerRamMib === undefined ? stored.workerRamMib : params.workerRamMib,
    workerCpu: params.workerCpu === undefined ? stored.workerCpu : params.workerCpu
  }
  if (ctx.orchestrationCaller && loosensResources(stored, resourcePolicy)) {
    throw new OrchestrationError(
      'forbidden',
      `An agent session can only tighten ${params.host}’s worker budget and reserves; loosening them is done by you outside an agent session. No effects were applied.`,
      { effectsApplied: false }
    )
  }
  // Synchronous writes after every check: either all of them apply or none.
  writeHostSettings(db, environmentId, settings, peerFingerprint)
  if (
    params.ramReserveMib !== undefined ||
    params.diskFloorMib !== undefined ||
    params.workerRamMib !== undefined ||
    params.workerCpu !== undefined
  ) {
    writeResourcePolicy(db, environmentId, resourcePolicy)
  }
  return { environmentId, settings, resourcePolicy }
}

/**
 * The tier account grants read: the registry's, and `none` for a host it does not know or one
 * answering under another pairing than the one its trust was given to.
 */
export function hostTrustTier(
  runtime: Pick<OrcaRuntimeService, 'getOrchestrationDb'>,
  environmentId: string,
  peerFingerprint: string
): HostTrustTier {
  return hostSettings(runtime.getOrchestrationDb(), environmentId, peerFingerprint).trust
}
