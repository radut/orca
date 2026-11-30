import type { OrcaRuntimeService } from '../../../../../orca-runtime'
import { getRemoteDispatch } from '../../../../../orchestration/db/remote-owned/remote-dispatch-records'
import { federationLeases, type DispatchLeaseEvent } from './worker-move-leases'

/**
 * Until placement owns the choice: every paired server whose lease is live, or that has no lease
 * (nothing ran there yet). Away, suspect, lost and left servers never take a resume.
 */
export async function resumeCandidates(
  runtime: OrcaRuntimeService,
  event: DispatchLeaseEvent
): Promise<string[]> {
  const picked = await placementTargets(runtime, event)
  if (picked) {
    return picked
  }
  const servers = await runtime.listOrchestrationWorkerServers().catch(() => [])
  const states = serverLeaseStates(runtime)
  return servers
    .filter((server) => {
      const state = states.get(server.environmentId)
      return state === undefined || state === 'live'
    })
    .map((server) => server.environmentId)
}

export function serverLeaseStates(runtime: OrcaRuntimeService): Map<string, unknown> {
  const getLeases: unknown = Reflect.get(runtime, 'getFederationLeases')
  const leases: unknown =
    typeof getLeases === 'function' ? Reflect.apply(getLeases, runtime, []) : null
  const list: unknown = leases && typeof leases === 'object' ? Reflect.get(leases, 'list') : null
  const listed: unknown =
    typeof list === 'function'
      ? Reflect.get(Reflect.apply(list, leases, []) ?? {}, 'servers')
      : null
  const states = new Map<string, unknown>()
  for (const server of Array.isArray(listed) ? listed : []) {
    const id: unknown =
      typeof server === 'object' && server ? Reflect.get(server, 'environmentId') : null
    if (typeof id === 'string') {
      states.set(id, Reflect.get(server, 'state'))
    }
  }
  return states
}

export function stillLost(runtime: OrcaRuntimeService, dispatchId: string): boolean {
  const lease = federationLeases(runtime)?.getDispatchLease(dispatchId)
  return (
    typeof lease === 'object' &&
    lease !== null &&
    Reflect.get(lease, 'state') === 'lost' &&
    Reflect.get(lease, 'resolution') === null
  )
}

/**
 * Placement's choice when this build has it (`pickWorkerTarget`): live hosts that accept the work,
 * run the agent and share no login, in its order; null leaves the interim rule.
 */
export async function placementTargets(
  runtime: OrcaRuntimeService,
  event: DispatchLeaseEvent
): Promise<string[] | null> {
  const pick: unknown = Reflect.get(runtime, 'pickWorkerTarget')
  if (typeof pick !== 'function') {
    return null
  }
  const record = getRemoteDispatch(runtime.getOrchestrationDb(), event.dispatchId)
  const answer: unknown = await Promise.resolve(
    Reflect.apply(pick, runtime, [
      {
        taskId: event.taskId,
        ...(record?.agent ? { agent: record.agent } : {}),
        exclude: [event.environmentId],
        needs: 'resume'
      }
    ])
  ).catch(() => null)
  const targets = answer && typeof answer === 'object' ? Reflect.get(answer, 'targets') : null
  if (!Array.isArray(targets)) {
    // A refusal names why nothing fits; the next try asks again.
    return []
  }
  return targets.flatMap((target: unknown) =>
    target === null ? ['here'] : typeof target === 'string' ? [target] : []
  )
}
