import { z } from 'zod'
import { lazyZodSchema } from '../../../../../../../shared/schema/lazy-zod-schema'
import type { OrcaRuntimeService } from '../../../../../orca-runtime'
import { getRemoteDispatch } from '../../../../../orchestration/db/remote-owned/remote-dispatch-records'
import { federationLeases, type DispatchLeaseEvent, type LeaseHost } from './worker-move-leases'

/** What placement is asked for a lost worker's new host. */
export type WorkerTargetRequest = {
  taskId: string
  agent?: string
  exclude: string[]
  needs: 'resume'
}

/** The runtime as resume sees it: placement's chooser when this build has one. */
export type ResumeHost = LeaseHost &
  Pick<OrcaRuntimeService, 'listOrchestrationWorkerServers'> & {
    pickWorkerTarget?: (request: WorkerTargetRequest) => Promise<unknown>
  }

const PickedTargets = lazyZodSchema(() =>
  z.object({ ok: z.literal(true), targets: z.array(z.string().nullable()) })
)

/**
 * Where a lost worker may resume, best first (`here` is this coordinator): placement's choice when
 * present, else every paired server whose lease is live or absent (nothing ran there yet). Away,
 * suspect, lost and left servers never take a resume.
 */
export async function resumeCandidates(
  runtime: ResumeHost,
  event: DispatchLeaseEvent
): Promise<string[]> {
  if (runtime.pickWorkerTarget) {
    return placementTargets(runtime, runtime.pickWorkerTarget, event)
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

/** Placement's live hosts that accept the work, run the agent and share no login, in its order. */
async function placementTargets(
  runtime: ResumeHost,
  pick: (request: WorkerTargetRequest) => Promise<unknown>,
  event: DispatchLeaseEvent
): Promise<string[]> {
  const record = getRemoteDispatch(runtime.getOrchestrationDb(), event.dispatchId)
  const answer = await pick({
    taskId: event.taskId,
    ...(record?.agent ? { agent: record.agent } : {}),
    exclude: [event.environmentId],
    needs: 'resume'
  }).catch(() => null)
  const parsed = PickedTargets.safeParse(answer)
  // A refusal names why nothing fits; the next try asks again.
  return parsed.success ? parsed.data.targets.map((target) => target ?? 'here') : []
}

export function serverLeaseStates(runtime: LeaseHost): Map<string, string> {
  const servers = federationLeases(runtime)?.list().servers ?? []
  return new Map(servers.map((server) => [server.environmentId, server.state]))
}

/** Still lost and unresolved: nothing came back or re-placed it meanwhile. */
export function stillLost(runtime: LeaseHost, dispatchId: string): boolean {
  const lease = federationLeases(runtime)?.getDispatchLease(dispatchId)
  return lease?.state === 'lost' && lease.resolution === null
}

/** Who a move nobody typed starts as: the Run's bound coordinator, else whoever made the Task,
 *  since a start from anyone else is refused for its Run. */
export function moveCallerForTask(
  runtime: Pick<OrcaRuntimeService, 'getOrchestrationDb'>,
  taskId: string,
  fallback: string
): string {
  const db = runtime.getOrchestrationDb()
  const task = db.getTask(taskId)
  return (
    (task ? db.getRun(task.run_id)?.coordinator_handle : null) ??
    task?.created_by_terminal_handle ??
    fallback
  )
}
