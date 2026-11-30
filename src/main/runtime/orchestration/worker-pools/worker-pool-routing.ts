// What remote-owned routing asks of worker pools; loaded on use so a coordinator without pools pays nothing.
import type { OrcaRuntimeService } from '../../orca-runtime'
import type { RpcContext, RpcRequest } from '../../rpc/core'
import {
  checkDeclaredOrchestrationAccess,
  type OrchestrationMethodAccessDeclaration
} from '../../rpc/methods/orchestration/access/orchestration-method-access'
import { ORCA_SESSION_ADDRESS_PREFIX } from '../../../../shared/agent-session/identity/orca-session-address-prefix'

type Routed = { handled: false } | { handled: true; result: unknown }
type ServerRoute = (
  runtime: OrcaRuntimeService,
  request: RpcRequest,
  access: OrchestrationMethodAccessDeclaration,
  values: Record<string, unknown>,
  ctx: RpcContext,
  on: string
) => Promise<Routed>

/** Undefined where no Orca user data resolves (a runtime without an app); such a runtime has no pools. */
async function userDataPath(): Promise<string | undefined> {
  try {
    const { getRuntimeEnvironmentRegistryRoot } =
      await import('../../../ipc/runtime-environments/catalog/runtime-environment-registry-root')
    return getRuntimeEnvironmentRegistryRoot() || undefined
  } catch {
    return undefined
  }
}

/**
 * `worker-start --on <pool>`: the pool picks, wakes or creates the server, or queues the start.
 * Any other call, or an `on` that names no pool, goes the ordinary server route.
 */
export async function routeViaWorkerPool(
  serverRoute: ServerRoute,
  runtime: OrcaRuntimeService,
  request: RpcRequest,
  access: OrchestrationMethodAccessDeclaration,
  values: Record<string, unknown>,
  ctx: RpcContext,
  on: string
): Promise<Routed> {
  const terminal = values.terminal
  if (
    request.method !== 'orchestration.workerStart' ||
    (typeof terminal === 'string' && terminal.startsWith(ORCA_SESSION_ADDRESS_PREFIX)) ||
    values.origin !== undefined
  ) {
    return serverRoute(runtime, request, access, values, ctx, on)
  }
  const root = await userDataPath()
  if (root === undefined) {
    return serverRoute(runtime, request, access, values, ctx, on)
  }
  const { findWorkerPool } = await import('./worker-pool-config')
  const pool = findWorkerPool(root, on)
  if (!pool) {
    return serverRoute(runtime, request, access, values, ctx, on)
  }
  checkDeclaredOrchestrationAccess(access, values, ctx)
  const { startOnWorkerPool } = await import('./worker-pool-start')
  return {
    handled: true,
    result: await startOnWorkerPool({
      runtime,
      userDataPath: root,
      pool,
      values,
      ctx,
      requestId: request.orchestrationRequestId
    })
  }
}

/** A pool server asleep since its worker went idle wakes before a command reaches it. */
export async function wakePooledServer(environmentId: string): Promise<void> {
  const root = await userDataPath()
  if (root === undefined) {
    return
  }
  const { wakeWorkerPoolServer } = await import('./worker-pool-wake')
  await wakeWorkerPoolServer(root, environmentId)
}
