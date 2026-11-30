import type { OrcaRuntimeService } from '../../orca-runtime'
import {
  endHostDrain,
  listHostDrains,
  setDrainWorker,
  startHostDrain
} from '../db/hosts/host-drain-store'
import { readServerLease } from '../db/federation/federation-lease-store'
import { moveWorker } from '../../rpc/methods/orchestration/worker/move/worker-move'
import {
  moveCallerForTask,
  resumeCandidates
} from '../../rpc/methods/orchestration/worker/move/resume-candidates'
import { COORDINATOR_HOST_ID } from '../../../../shared/orchestration/hosts/host-registry-contract'
import { recordFleetEvent, noteFleetChanged } from './fleet-event-bus'
import { listFleetHostWorkers } from './fleet-host-workers'
import { fleetHostId, requireFleetOwner, type FleetActionContext } from './fleet-owner-gate'

const DRAIN_CALLER = 'orca:host-drain'

/** One worker's planned move: the host it would go to now, or why none fits. */
export type DrainPlanItem = {
  dispatchId: string
  title: string | null
  to: string | null
  why: string | null
}

export type HostDrainResult = { environmentId: string; started: boolean; plan: DrainPlanItem[] }

async function targetFor(
  runtime: OrcaRuntimeService,
  environmentId: string,
  dispatchId: string,
  taskId: string | null
): Promise<string | null> {
  if (!taskId) {
    return null
  }
  const candidates = await resumeCandidates(runtime, {
    kind: 'dispatch_lost',
    dispatchId,
    taskId,
    environmentId
  })
  const here = environmentId === COORDINATOR_HOST_ID ? 'here' : environmentId
  return candidates.find((candidate) => candidate !== here && candidate !== environmentId) ?? null
}

async function planDrain(runtime: OrcaRuntimeService, environmentId: string) {
  const workers = listFleetHostWorkers(runtime.getOrchestrationDb(), environmentId)
  return Promise.all(
    workers.map(async (worker) => {
      const to = await targetFor(runtime, environmentId, worker.dispatchId, worker.taskId)
      return {
        dispatchId: worker.dispatchId,
        taskId: worker.taskId,
        title: worker.title,
        to,
        why: to ? null : 'no other live host fits it now'
      }
    })
  )
}

/** Stops new work going to a host and moves its workers away, each at its next turn end.
 *  `dryRun` only returns the plan. Runs on after this answers; undrain ends it. */
export async function drainHost(
  runtime: OrcaRuntimeService,
  params: { host: string; dryRun?: boolean },
  ctx: FleetActionContext
): Promise<HostDrainResult> {
  requireFleetOwner(ctx, 'Draining a host')
  const environmentId = await fleetHostId(runtime, params.host)
  const plan = await planDrain(runtime, environmentId)
  const view = plan.map(({ taskId: _taskId, ...item }) => item)
  if (params.dryRun) {
    return { environmentId, started: false, plan: view }
  }
  const db = runtime.getOrchestrationDb()
  const started = startHostDrain(db, environmentId)
  for (const item of plan) {
    setDrainWorker(db, environmentId, item.dispatchId, 'waiting_for_turn')
  }
  if (started) {
    recordFleetEvent(db, {
      kind: 'host_drain_started',
      environmentId,
      name: hostName(runtime, environmentId),
      pool: null,
      dispatchId: null
    })
  }
  noteFleetChanged()
  void runDrain(runtime, environmentId)
  return { environmentId, started, plan: view }
}

/** Ends a drain: the host takes new work again; moves already done stay done. */
export async function undrainHost(
  runtime: OrcaRuntimeService,
  params: { host: string },
  ctx: FleetActionContext
): Promise<{ environmentId: string; ended: boolean }> {
  requireFleetOwner(ctx, 'Undraining a host')
  const environmentId = await fleetHostId(runtime, params.host)
  const db = runtime.getOrchestrationDb()
  const ended = endHostDrain(db, environmentId)
  if (ended) {
    recordFleetEvent(db, {
      kind: 'host_drain_ended',
      environmentId,
      name: hostName(runtime, environmentId),
      pool: null,
      dispatchId: null
    })
    noteFleetChanged()
  }
  return { environmentId, ended }
}

function hostName(runtime: OrcaRuntimeService, environmentId: string): string {
  if (environmentId === COORDINATOR_HOST_ID) {
    return COORDINATOR_HOST_ID
  }
  return (
    readServerLease(runtime.getOrchestrationDb(), environmentId)?.environmentName ?? environmentId
  )
}

const running = new Set<string>()

/** Moves each worker still waiting, one at a time; a move seals at the worker's turn end. */
async function runDrain(runtime: OrcaRuntimeService, environmentId: string): Promise<void> {
  if (running.has(environmentId)) {
    return
  }
  running.add(environmentId)
  try {
    const db = runtime.getOrchestrationDb()
    for (;;) {
      const drain = listHostDrains(db).get(environmentId)
      const next = drain?.workers.find(
        (w) => w.state === 'waiting_for_turn' || w.state === 'moving'
      )
      if (!next) {
        return
      }
      await moveOne(runtime, environmentId, next.dispatchId)
      noteFleetChanged()
    }
  } finally {
    running.delete(environmentId)
  }
}

async function moveOne(
  runtime: OrcaRuntimeService,
  environmentId: string,
  dispatchId: string
): Promise<void> {
  const db = runtime.getOrchestrationDb()
  const worker = listFleetHostWorkers(db, environmentId).find((w) => w.dispatchId === dispatchId)
  if (!worker?.taskId) {
    // It ended (or moved) on its own meanwhile.
    setDrainWorker(db, environmentId, dispatchId, 'moved', 'ended before it was moved')
    return
  }
  const to = await targetFor(runtime, environmentId, dispatchId, worker.taskId)
  if (!to) {
    setDrainWorker(db, environmentId, dispatchId, 'failed', 'no other live host fits it now')
    return
  }
  setDrainWorker(db, environmentId, dispatchId, 'moving')
  noteFleetChanged()
  try {
    await moveWorker(
      { dispatch: dispatchId, to, from: moveCallerForTask(runtime, worker.taskId, DRAIN_CALLER) },
      { runtime },
      'moving'
    )
    setDrainWorker(db, environmentId, dispatchId, 'moved')
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    setDrainWorker(db, environmentId, dispatchId, 'failed', reason.slice(0, 240))
  }
}

/** After a restart: drains with workers still to move carry on. */
export function resumeHostDrains(runtime: OrcaRuntimeService): void {
  try {
    for (const [environmentId, drain] of listHostDrains(runtime.getOrchestrationDb())) {
      if (drain.workers.some((w) => w.state === 'waiting_for_turn' || w.state === 'moving')) {
        void runDrain(runtime, environmentId)
      }
    }
  } catch (error) {
    console.warn('[fleet] could not resume host drains', error)
  }
}
