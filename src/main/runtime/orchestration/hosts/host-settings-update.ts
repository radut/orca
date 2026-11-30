import type { OrcaRuntimeService } from '../../orca-runtime'
import type { RpcContext } from '../../rpc/core'
import { OrchestrationError } from '../orchestration-error'
import { hostSettings, writeHostSettings } from '../db/hosts/host-registry-store'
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

/** The host's environment ID: `local` for this coordinator, else the paired server it names. */
async function resolveHostId(runtime: OrcaRuntimeService, host: string): Promise<string> {
  if (host === COORDINATOR_HOST_ID) {
    return host
  }
  return (await runtime.resolveOrchestrationWorkerServer(host)).environmentId
}

/**
 * The owner's settings for a host. Labels, class, weight and cap may come from any caller on this
 * Orca; raising trust is the owner's own act, so an agent session or a paired Orca can only lower it.
 */
export async function updateHostSettings(
  runtime: OrcaRuntimeService,
  params: SetParams,
  ctx: Pick<RpcContext, 'orchestrationCaller'>
): Promise<{ environmentId: string; settings: HostSettings }> {
  if (ctx.orchestrationCaller?.kind === 'peer') {
    throw new OrchestrationError('forbidden', 'A paired Orca cannot change this Orca’s hosts.')
  }
  const environmentId = await resolveHostId(runtime, params.host)
  const db = runtime.getOrchestrationDb()
  const current = hostSettings(db, environmentId)
  if (params.trust && rank(params.trust) > rank(current.trust) && ctx.orchestrationCaller) {
    throw new OrchestrationError(
      'forbidden',
      `Raising ${params.host}’s trust to ${params.trust} must be done by you outside an agent session. No effects were applied.`,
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
  writeHostSettings(db, environmentId, settings)
  return { environmentId, settings }
}

/** The tier account grants read: the registry's, `none` for any host it does not know. */
export function hostTrustTier(
  runtime: Pick<OrcaRuntimeService, 'getOrchestrationDb'>,
  environmentId: string
): HostTrustTier {
  return hostSettings(runtime.getOrchestrationDb(), environmentId).trust
}
