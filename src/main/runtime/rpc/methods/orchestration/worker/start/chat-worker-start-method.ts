import type { z } from 'zod'
import type { RpcContext } from '../../../../core'
import { ChatWorkerStartParams } from '../../../../../../../shared/rpc-contract/orchestration/orchestration-worker-move-params'
import { WorkerStartParams } from '../../../../../../../shared/rpc-contract/orchestration/orchestration-worker-start-params'
import { parseOrcaSessionAddress } from '../../../../../../../shared/agent-session/identity/orca-session-address'
import { OrchestrationError } from '../../../../../orchestration/orchestration-error'
import { defineOrchestrationMethod } from '../../access/orchestration-method-access'
import { isPersonCaller } from '../../access/worker-approval-access'
import { refuseWhenWorkerFleetOff } from '../../../../../orchestration/federation/worker-fleet-switch'
import { moveCallerContext } from '../move/worker-move-coordinator'
import { startWorker } from '../worker-start-method'

export const ORCHESTRATION_CHAT_WORKER_START_METHODS = [
  defineOrchestrationMethod({
    name: 'orchestration.chatWorkerStart',
    // No declared caller: a chat is never one. The person is checked here and the start acts as the chat.
    access: { kind: 'localOnly', targets: {} },
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'execution-host', teammate: 'refused' },
    params: ChatWorkerStartParams,
    handler: async (params, ctx) => startChatWorker(params, ctx)
  })
]

async function startChatWorker(
  params: z.infer<typeof ChatWorkerStartParams>,
  ctx: RpcContext
): Promise<unknown> {
  if (!isPersonCaller(ctx) || !parseOrcaSessionAddress(params.chat)) {
    throw new OrchestrationError(
      'invalid_argument',
      'Only a person starts a worker for a chat, named by its Orca session ID. No effects were applied.',
      { effectsApplied: false }
    )
  }
  const acting = await moveCallerContext(ctx, params.chat)
  const values = { spec: params.spec, from: params.chat }
  if (!params.pool) {
    return startWorker(WorkerStartParams.parse(values), acting)
  }
  refuseWhenWorkerFleetOff(ctx.runtime, 'Starting a worker in a pool')
  return startInPool(acting, {
    ...values,
    on: `pool=${params.pool}`,
    // The pod has no checkout of the chat's workspace: it makes its own, as a move does.
    worktree: 'new-top-level'
  })
}

/** The pool path `worker-start --on pool=<name>` takes: placement picks (or makes) a pod, then the
 *  start runs there, or by today's remote attachment on an older pod. */
async function startInPool(ctx: RpcContext, values: Record<string, unknown>): Promise<unknown> {
  const { runtime } = ctx
  const { placeWorkerStart } =
    await import('../../../../../orchestration/hosts/host-worker-start-placement')
  const { linkStart } = await import('../../../../../orchestration/hosts/host-start-routing')
  const { serverOwnsPlacedWorkers, startRemoteOwnedWorker } =
    await import('../../../../../orchestration/federation/remote-owned/remote-owned-start')
  const placed = await placeWorkerStart(runtime, values, ctx, undefined)
  try {
    const start = WorkerStartParams.parse(placed.values)
    const server = start.on
      ? await runtime.parts.orchestration.resolveOrchestrationWorkerServer(start.on)
      : null
    const result =
      server && (await serverOwnsPlacedWorkers(runtime, server))
        ? await startRemoteOwnedWorker(runtime, start, ctx, undefined)
        : await startWorker(start, ctx)
    linkStart(runtime, placed, result)
    return result
  } finally {
    placed.release()
  }
}
