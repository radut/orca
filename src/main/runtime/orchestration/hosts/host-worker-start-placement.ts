import type { OrcaRuntimeService } from '../../orca-runtime'
import type { RpcContext } from '../../rpc/core'
import { OrchestrationError } from '../orchestration-error'
import { remoteForwardKey } from '../federation/remote-owned/remote-forward-caller'
import { findHostPlacement } from '../db/hosts/host-placement-store'
import { recordWorkNeeds } from '../db/hosts/host-work-needs-store'
import {
  COORDINATOR_HOST_ID,
  effectiveMaxWorkers,
  type WorkWeight
} from '../../../../shared/orchestration/hosts/host-registry-contract'
import {
  HostSelectorError,
  parseHostSelector,
  type HostSelector
} from '../../../../shared/orchestration/hosts/host-selector'
import { roomRefusal } from '../../../../shared/orchestration/hosts/host-placement'
import type { PlacementExplanation } from '../../../../shared/orchestration/hosts/host-placement-explain'
import { fitSummary } from '../../../../shared/orchestration/hosts/host-resource-fit'
import type { WorkNeeds } from '../../../../shared/orchestration/hosts/host-resources-contract'
import { HOST_RESOURCES_MAX_AGE_MS } from './host-facts'
import { listRegisteredHosts } from './host-registry'
import { holdHost, NO_HOLD, serializedPlacement, withInFlight } from './host-placement-holds'
import { placeWithWait } from './host-placement-wait'
import { withHostFits } from './host-fit-inputs'
import { checkStartTarget } from './host-start-target'
import { placementRefused } from './host-pool-placement'
import { placeBySelector } from './host-start-placement'
import { startNeeds } from './host-start-needs'
import { LOGIN_REPORTING_AGENTS } from '../../../../shared/orchestration/hosts/host-agent-fit'
import { projectKeysOf, projectLimitRefusal } from './project-worker-limit'

type Values = Record<string, unknown>

/** The params to run the start with, and the hold on its host to drop once the start settled.
 *  note: what placement did to find room (woke or made a pool member), for the caller.
 *  key: the request key its needs were recorded under, to link them to the Dispatch it becomes. */
export type PlacedStart = {
  values: Values
  release: () => void
  note?: string
  explanation?: PlacementExplanation
  key?: string
}

function parseOn(on: string): HostSelector {
  try {
    return parseHostSelector(on)
  } catch (error) {
    if (error instanceof HostSelectorError) {
      throw new OrchestrationError('invalid_argument', `--on ${on}: ${error.message}`, {
        effectsApplied: false
      })
    }
    throw error
  }
}

/** The start's params for a host: placement inputs gone, `on` gone for this coordinator, else the server's ID. */
function paramsFor(values: Values, environmentId: string): Values {
  const {
    on: _on,
    weight: _weight,
    queueMs: _queueMs,
    profile: _profile,
    ramMib: _ramMib,
    diskMib: _diskMib,
    prefer: _prefer,
    ...rest
  } = values
  return environmentId === COORDINATOR_HOST_ID ? rest : { ...rest, on: environmentId }
}

/** The caller's workspace a new-child start grows from (its project's other workers rank first). */
function newChildWorkspace(values: Values, ctx: RpcContext): string | null {
  const caller = ctx.orchestrationCaller
  return values.worktree === 'new-child' && caller && caller.kind !== 'peer'
    ? caller.workspaceId
    : null
}

export type NamedPlacement = {
  environmentId: string
  name: string
  weight: WorkWeight
  needs: WorkNeeds
  key: string | undefined
  waitMs: number
  projectKeys: readonly string[]
}

/**
 * A start named to one host (`--on <host>` or `--on local`) still needs room there: its worker cap,
 * the owner's worker budget and its live free RAM and disk, decided in the same serialized step
 * as selector placements and held until the start settled. Its lease is not judged here (named
 * starts keep going the way they always did); only room is.
 */
export async function placeOnNamedHost(
  runtime: OrcaRuntimeService,
  target: NamedPlacement
): Promise<{ release: () => void; explanation: PlacementExplanation }> {
  const db = runtime.getOrchestrationDb()
  const attempt = () =>
    serializedPlacement(async () => {
      const projectFull = projectLimitRefusal(db, target.projectKeys)
      if (projectFull) {
        throw placementRefused(`${projectFull}.`, undefined, true)
      }
      const hosts = await listRegisteredHosts(runtime, {
        refresh: 'stale',
        maxAgeMs: HOST_RESOURCES_MAX_AGE_MS,
        only: target.environmentId
      })
      const own = hosts.filter((h) => h.environmentId === target.environmentId)
      const [host] = withInFlight(withHostFits(db, own, {}))
      // The owner's drain stops work named straight to the host too; waiting would not help.
      if (host?.draining) {
        throw placementRefused(`${target.name} is draining.`)
      }
      const why = host
        ? roomRefusal(host, {
            needs: target.needs,
            reportsNotBefore: Date.now() - HOST_RESOURCES_MAX_AGE_MS
          })
        : null
      if (why) {
        throw placementRefused(`${target.name} ${why}.`, undefined, true)
      }
      const explanation: PlacementExplanation = {
        on: target.name,
        needs: target.needs,
        chosen: {
          environmentId: target.environmentId,
          name: target.name,
          why: host
            ? `named; ${fitSummary(host.fit, target.needs, host.load, effectiveMaxWorkers(host))}`
            : 'named'
        },
        others: []
      }
      if (target.key) {
        recordWorkNeeds(
          db,
          target.key,
          {
            environmentId: target.environmentId,
            weight: target.weight,
            needs: target.needs,
            projectKeys: target.projectKeys
          },
          explanation
        )
      }
      return {
        release: holdHost(target.environmentId, {
          key: target.key,
          needs: target.needs,
          projectKeys: target.projectKeys
        }),
        explanation
      }
    })
  return placeWithWait(target.key, target.waitMs, attempt)
}

/**
 * Turns a start's `--on` into the host it runs on: `local` runs it here, a name stays that server,
 * and a selector picks the best live host for the work's weight, needs and agent. Either way the
 * host must have room for the work's needs. A retry of the same request goes to the host (and
 * pairing) its first try was placed on, so a start is never sent to two hosts. Every target is
 * checked before anything is sent: a host that left is refused.
 */
export async function placeWorkerStart(
  runtime: OrcaRuntimeService,
  values: Values,
  ctx: RpcContext,
  requestId: string | undefined
): Promise<PlacedStart> {
  const on = typeof values.on === 'string' ? values.on : undefined
  if (on === undefined) {
    return { values, release: NO_HOLD }
  }
  const { weight, needs } = startNeeds(values)
  const agent = typeof values.agent === 'string' ? values.agent : null
  const selector = parseOn(on)
  const from = typeof values.from === 'string' ? values.from : undefined
  const key = remoteForwardKey(runtime, ctx, from, requestId)?.key
  const waitMs = typeof values.queueMs === 'number' ? values.queueMs : 0
  if (selector.kind === 'host') {
    const server =
      selector.name === COORDINATOR_HOST_ID
        ? null
        : await checkStartTarget(runtime, selector.name, { agent })
    const environmentId = server?.environmentId ?? COORDINATOR_HOST_ID
    const named = await placeOnNamedHost(runtime, {
      environmentId,
      name: server?.name ?? COORDINATOR_HOST_ID,
      weight,
      needs,
      key,
      waitMs,
      projectKeys: projectKeysOf(runtime.getOrchestrationDb(), values)
    })
    return { values: paramsFor(values, environmentId), ...named, key }
  }
  const earlier = key ? findHostPlacement(runtime.getOrchestrationDb(), key) : null
  const placed = earlier
    ? { pin: earlier, release: NO_HOLD, note: undefined, explanation: undefined }
    : await placeBySelector(runtime, {
        selector,
        weight,
        needs,
        locality: {
          hostRepo: typeof values.repo === 'string' ? values.repo : null,
          callerWorktree: newChildWorkspace(values, ctx)
        },
        agent,
        key,
        waitMs,
        prefer: typeof values.prefer === 'string' ? values.prefer : undefined,
        viaCoordinatorAccount:
          typeof values.account === 'string' && !!agent && LOGIN_REPORTING_AGENTS.includes(agent),
        projectKeys: projectKeysOf(runtime.getOrchestrationDb(), values)
      })
  try {
    if (placed.pin.environmentId !== COORDINATOR_HOST_ID) {
      await checkStartTarget(runtime, placed.pin.environmentId, { pin: placed.pin })
    }
    return {
      values: paramsFor(values, placed.pin.environmentId),
      release: placed.release,
      note: placed.note,
      explanation: placed.explanation,
      key
    }
  } catch (error) {
    placed.release()
    throw error
  }
}
