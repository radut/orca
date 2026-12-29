// What remote-owned routing asks of the host registry; loaded only for a start with --on.
import type { OrcaRuntimeService } from '../../orca-runtime'
import type { RpcContext, RpcRequest } from '../../rpc/core'
import {
  checkDeclaredOrchestrationAccess,
  type OrchestrationMethodAccessDeclaration
} from '../../rpc/methods/orchestration/access/orchestration-method-access'
import { ORCA_SESSION_ADDRESS_PREFIX } from '../../../../shared/agent-session/identity/orca-session-address-prefix'
import { placeWorkerStart } from './host-worker-start-placement'
import type { PlacedStart } from './host-named-placement'
import { linkWorkNeeds } from '../db/hosts/host-work-needs-store'
import { armWorkUsageSampler } from './work-usage-sampler'
import { recordWorkerAttachment } from '../db/worker-dispatch/worker-attachment-store'
import type { PlacementExplanation } from '../../../../shared/orchestration/hosts/host-placement-explain'
import { isWorkerFleetOn } from '../federation/worker-fleet-switch'
import { adviseUnplacedStart, recordPlacedWeight } from './heavy-work-advisor'

/** Not routed: run here, with these params when placement rewrote them, and drop the placement's
 *  hold on its host once that run settled; settled sees the run's answer (its Dispatch). */
export type HostRouted =
  | {
      handled: false
      params?: Record<string, unknown>
      release?: () => void
      /** Sees the run's answer and returns it with the placement's reasons. */
      settled?: (result: unknown) => unknown
    }
  | { handled: true; result: unknown }

function dispatchIdOf(result: unknown): string | undefined {
  return typeof result === 'object' &&
    result !== null &&
    'dispatchId' in result &&
    typeof result.dispatchId === 'string'
    ? result.dispatchId
    : undefined
}

/** Links the start's recorded needs (and reasons) to the Dispatch it became. */
export function linkStart(runtime: OrcaRuntimeService, placed: PlacedStart, result: unknown): void {
  const dispatchId = dispatchIdOf(result)
  if (placed.key && dispatchId) {
    linkWorkNeeds(runtime.parts.orchestration.getOrchestrationDb(), placed.key, { dispatchId })
  }
  const on = typeof placed.values.on === 'string' ? placed.values.on : undefined
  if (placed.weighed && on && dispatchId) {
    recordPlacedWeight(
      runtime.parts.orchestration.getOrchestrationDb(),
      placed.weighed,
      on,
      dispatchId
    )
  }
  if (dispatchId && (placed.key || placed.weighed)) {
    armWorkUsageSampler(runtime)
  }
  if (placed.attach && dispatchId) {
    // The home side's own record of what this agent is attached to (the host keeps one too).
    recordWorkerAttachment(runtime.parts.orchestration.getOrchestrationDb(), {
      ...placed.attach,
      dispatchId
    })
  }
}

function text(values: Record<string, unknown>, field: string): string | undefined {
  const value = values[field]
  return typeof value === 'string' && value !== '' ? value : undefined
}

/** The `--on` a call is routed by; an attached start (--with) is placed where its worker's
 *  worktree is, with or without --on. Undefined: the call runs here unrouted. */
export function startOn(
  method: string,
  values: Record<string, unknown>,
  serverField: string | undefined
): string | undefined {
  const on = serverField ? text(values, serverField) : undefined
  const attached = method === 'orchestration.workerStart' && text(values, 'with') !== undefined
  return on ?? (attached ? '' : undefined)
}

type ServerRoute = (
  runtime: OrcaRuntimeService,
  request: RpcRequest,
  access: OrchestrationMethodAccessDeclaration,
  values: Record<string, unknown>,
  ctx: RpcContext,
  on: string
) => Promise<{ handled: false } | { handled: true; result: unknown }>

/**
 * `worker-start --on <host | selector | local>`: placement picks the host, then the ordinary
 * server route runs the start there; any other `--on` call goes the server route unchanged.
 * Without `--on` the call runs here.
 */
export async function routeStartByPlacement(
  serverRoute: ServerRoute,
  runtime: OrcaRuntimeService,
  request: RpcRequest,
  access: OrchestrationMethodAccessDeclaration,
  values: Record<string, unknown>,
  ctx: RpcContext,
  on: string | undefined
): Promise<HostRouted> {
  const terminal = values.terminal
  const placeable =
    isWorkerFleetOn(runtime) &&
    request.method === 'orchestration.workerStart' &&
    !(typeof terminal === 'string' && terminal.startsWith(ORCA_SESSION_ADDRESS_PREFIX)) &&
    values.origin === undefined
  if (on === undefined) {
    return placeable && values.terminal === undefined && values.retryOf === undefined
      ? unplacedStart(runtime, values)
      : { handled: false }
  }
  // Off: `--on` names one paired server, as before placement (no selectors, room checks or --with).
  if (!placeable) {
    // An attached start never routes by an empty --on: it runs here, where its start refuses it.
    return on === '' ? { handled: false } : serverRoute(runtime, request, access, values, ctx, on)
  }
  checkDeclaredOrchestrationAccess(access, values, ctx)
  const placed = await placeWorkerStart(runtime, values, ctx, request.orchestrationRequestId)
  const placedOn = typeof placed.values.on === 'string' ? placed.values.on : undefined
  const settled = (result: unknown): unknown => {
    linkStart(runtime, placed, result)
    return withPlacementNote({ handled: true, result }, placed.note, placed.explanation).result
  }
  if (placedOn === undefined) {
    return { handled: false, params: placed.values, release: placed.release, settled }
  }
  try {
    const routed = await serverRoute(runtime, request, access, placed.values, ctx, placedOn)
    if (routed.handled) {
      const result = settled(routed.result)
      placed.release()
      return { handled: true, result }
    }
    // An older server: the start runs by today's remote attachment, which records it there.
    return { handled: false, params: placed.values, release: placed.release, settled }
  } catch (error) {
    placed.release()
    throw error
  }
}

/** No --on: light work runs here; heavy work is refused here with where to start it, unless no
 *  worker host exists, when it runs here and says so. */
async function unplacedStart(
  runtime: OrcaRuntimeService,
  values: Record<string, unknown>
): Promise<HostRouted> {
  const { estimate, advice } = await adviseUnplacedStart(runtime, values)
  if (estimate.weight === 'light') {
    return { handled: false }
  }
  return {
    handled: false,
    settled: (result) =>
      withPlacementNote(
        { handled: true, result },
        `Heavy work on the coordinator: ${advice.why}.`,
        undefined
      ).result
  }
}

/** The start's answer with what placement did to find room (e.g. woke a pool member) and why it
 *  chose the host. */
function withPlacementNote(
  routed: { handled: true; result: unknown },
  note: string | undefined,
  explanation: PlacementExplanation | undefined
): { handled: true; result: unknown } {
  const result = routed.result
  if (
    (!note && !explanation) ||
    typeof result !== 'object' ||
    result === null ||
    Array.isArray(result)
  ) {
    return routed
  }
  return {
    handled: true,
    result: {
      ...result,
      ...(note ? { placementNote: note } : {}),
      ...(explanation ? { placement: explanation } : {})
    }
  }
}
