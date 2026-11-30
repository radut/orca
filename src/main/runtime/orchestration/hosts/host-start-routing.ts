// What remote-owned routing asks of the host registry; loaded only for a start with --on.
import type { OrcaRuntimeService } from '../../orca-runtime'
import type { RpcContext, RpcRequest } from '../../rpc/core'
import {
  checkDeclaredOrchestrationAccess,
  type OrchestrationMethodAccessDeclaration
} from '../../rpc/methods/orchestration/access/orchestration-method-access'
import { ORCA_SESSION_ADDRESS_PREFIX } from '../../../../shared/agent-session/identity/orca-session-address-prefix'
import { placeWorkerStart } from './host-start-placement'

/** Not routed: run here, with these params when placement rewrote them. */
export type HostRouted =
  | { handled: false; params?: Record<string, unknown> }
  | { handled: true; result: unknown }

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
 */
export async function routeStartByPlacement(
  serverRoute: ServerRoute,
  runtime: OrcaRuntimeService,
  request: RpcRequest,
  access: OrchestrationMethodAccessDeclaration,
  values: Record<string, unknown>,
  ctx: RpcContext,
  on: string
): Promise<HostRouted> {
  const terminal = values.terminal
  if (
    request.method !== 'orchestration.workerStart' ||
    (typeof terminal === 'string' && terminal.startsWith(ORCA_SESSION_ADDRESS_PREFIX)) ||
    values.origin !== undefined
  ) {
    return serverRoute(runtime, request, access, values, ctx, on)
  }
  checkDeclaredOrchestrationAccess(access, values, ctx)
  const placed = await placeWorkerStart(
    runtime,
    values,
    ctx,
    request.orchestrationRequestId,
    'heavy'
  )
  try {
    const placedOn = typeof placed.values.on === 'string' ? placed.values.on : undefined
    if (placedOn === undefined) {
      return { handled: false, params: placed.values }
    }
    const routed = await serverRoute(runtime, request, access, placed.values, ctx, placedOn)
    return routed.handled ? routed : { handled: false, params: placed.values }
  } finally {
    placed.release()
  }
}
