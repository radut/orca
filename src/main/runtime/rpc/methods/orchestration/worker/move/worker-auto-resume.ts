import type { OrcaRuntimeService } from '../../../../../orca-runtime'
import { getRemoteDispatch } from '../../../../../orchestration/db/remote-owned/remote-dispatch-records'
import { getRemoteRunLink } from '../../../../../orchestration/db/remote-owned/remote-run-links'
import { getTaskMoveGeneration } from '../../../../../orchestration/db/session-archive/session-archive-records'
import { callRemoteOwnedServer } from '../../../../../orchestration/federation/remote-owned/remote-owned-calls'
import { moveWorker } from './worker-move'
import {
  federationLeases,
  readDispatchLeaseEvent,
  readServerAwayEvent,
  readServerWokeEvent,
  type DispatchLeaseEvent
} from './worker-move-leases'

/** A lost worker is resumed elsewhere at most this many times, each after its backoff. */
export const AUTO_RESUME_BACKOFF_MS = [30_000, 120_000, 480_000] as const
const SUPERSEDE_TIMEOUT_MS = 30_000
// Away for these reasons a host's work moves (after this grace); a suspended pool resumes in place.
const AWAY_GRACE_MS: ReadonlyMap<string, number> = new Map([
  ['notice', 0],
  ['laptop_silent', 120_000]
])
// Shown as the caller of a resume nobody typed; the start binds by the Task's Run, not by it.
const AUTO_RESUME_CALLER = 'orca:auto-resume'

type Timer = { cancel: () => void }

export type WorkerAutoResumeDeps = {
  runtime: OrcaRuntimeService
  setTimer: (run: () => void, delayMs: number) => Timer
  /** Paired servers a lost worker may resume on, best first; the lost one is skipped. */
  candidates: () => Promise<string[]>
}

/**
 * Resumes workers the lease monitor reports lost (lease lapsed and the host proven gone): each is
 * re-placed from its archive on another live server as a retry of its Task. One that answers again
 * before its resume starts is left alone; one that answers after it was replaced is stopped there.
 */
export class WorkerAutoResume {
  private readonly pending = new Map<string, Timer>()
  /** Tries per lost Dispatch, failed or with nowhere to go; bounded like the backoff. */
  private readonly tries = new Map<string, number>()
  private unsubscribe: (() => void) | null = null

  constructor(private readonly deps: WorkerAutoResumeDeps) {}

  start(): boolean {
    const leases = federationLeases(this.deps.runtime)
    if (!leases || this.unsubscribe) {
      return Boolean(this.unsubscribe)
    }
    // Replay: a coordinator restarted while a worker was lost still resumes it.
    this.unsubscribe = leases.subscribe((event) => this.observe(event), { replayLost: true })
    return true
  }

  stop(): void {
    this.unsubscribe?.()
    this.unsubscribe = null
    for (const timer of this.pending.values()) {
      timer.cancel()
    }
    this.pending.clear()
  }

  observe(raw: unknown): void {
    const woke = readServerWokeEvent(raw)
    if (woke) {
      for (const dispatchId of woke.dispatchIds) {
        void this.answerWake(dispatchId, woke.environmentId, woke.wokeAt.get(dispatchId))
      }
      return
    }
    const away = readServerAwayEvent(raw)
    const grace = away ? AWAY_GRACE_MS.get(away.awayReason ?? '') : undefined
    if (away && grace !== undefined) {
      // A sleeping host's work moves from its last finished turn; the waking copy is a zombie. A
      // host that only fell silent gets a grace first, so a network blip moves nothing.
      for (const dispatchId of away.dispatchIds) {
        this.resumeAway(dispatchId, away.environmentId, grace)
      }
      return
    }
    const event = readDispatchLeaseEvent(raw)
    if (!event) {
      return
    }
    switch (event.kind) {
      case 'dispatch_lost':
        this.schedule(event)
        return
      case 'dispatch_zombie_seen':
        void this.supersede(event)
        return
      case 'dispatch_recovered':
      case 'dispatch_restarted':
        // Back before anyone re-placed it, or back on its own disk: re-placing would run it twice.
        this.cancel(event.dispatchId)
    }
  }

  private resumeAway(dispatchId: string, environmentId: string, graceMs: number): void {
    const record = getRemoteDispatch(this.deps.runtime.getOrchestrationDb(), dispatchId)
    if (!record || this.pending.has(dispatchId)) {
      return
    }
    const event = {
      kind: 'dispatch_lost' as const,
      dispatchId,
      taskId: record.task_id,
      environmentId
    }
    const timer = this.deps.setTimer(() => {
      this.pending.delete(dispatchId)
      // Back within the grace: nothing moves.
      if (serverLeaseStates(this.deps.runtime).get(environmentId) === 'away') {
        void this.resume(event, { away: true })
      }
    }, graceMs)
    this.pending.set(dispatchId, timer)
  }

  private schedule(event: DispatchLeaseEvent): void {
    if (this.pending.has(event.dispatchId)) {
      return
    }
    const used = this.tries.get(event.dispatchId) ?? 0
    const delay = AUTO_RESUME_BACKOFF_MS[used]
    if (delay === undefined) {
      console.warn('[orchestration] lost worker not resumed again: attempts used up', event)
      return
    }
    this.tries.set(event.dispatchId, used + 1)
    const timer = this.deps.setTimer(() => {
      this.pending.delete(event.dispatchId)
      void this.resume(event)
    }, delay)
    this.pending.set(event.dispatchId, timer)
  }

  private cancel(dispatchId: string): void {
    this.pending.get(dispatchId)?.cancel()
    this.pending.delete(dispatchId)
    this.tries.delete(dispatchId)
  }

  private async resume(event: DispatchLeaseEvent, options: { away?: true } = {}): Promise<void> {
    const { runtime } = this.deps
    // The lease may have recovered or been settled while this waited.
    if (!options.away && !stillLost(runtime, event.dispatchId)) {
      this.tries.delete(event.dispatchId)
      return
    }
    const task = runtime.getOrchestrationDb().getTask(event.taskId)
    const candidates = (await this.deps.candidates()).filter(
      (server) => server !== event.environmentId
    )
    for (const target of candidates) {
      try {
        await moveWorker(
          {
            dispatch: event.dispatchId,
            to: target,
            from: task?.created_by_terminal_handle ?? AUTO_RESUME_CALLER
          },
          { runtime },
          'resuming'
        )
        this.tries.delete(event.dispatchId)
        return
      } catch (error) {
        // Refused before anything ran (no agent CLI there, no project): the next server may take it.
        console.warn(
          '[orchestration] resuming a lost worker failed',
          event.dispatchId,
          target,
          error
        )
      }
    }
    this.schedule(event)
  }

  /**
   * A host woke with this worker frozen: let it go on when its Task is still its own and not being
   * moved, else fence and stop it there (the Task continues elsewhere).
   */
  private async answerWake(
    dispatchId: string,
    environmentId: string,
    wokeAt: string | undefined
  ): Promise<void> {
    const { runtime } = this.deps
    const db = runtime.getOrchestrationDb()
    const record = getRemoteDispatch(db, dispatchId)
    const link = record ? getRemoteRunLink(db, record.conversation_id) : undefined
    // Only a worker placed on the host that woke is answered for it.
    if (!record || !link || record.environment_id !== environmentId) {
      return
    }
    const move = getTaskMoveGeneration(db, record.task_id)
    const generation = move?.generation ?? 0
    const movedOn =
      record.task_settled_here !== 0 ||
      (move !== undefined && (move.current_dispatch_id !== dispatchId || move.state !== 'idle'))
    if (!movedOn) {
      this.cancel(dispatchId)
    }
    const call = (method: string, params: object) =>
      callRemoteOwnedServer(runtime, link, {
        method,
        params,
        timeoutMs: SUPERSEDE_TIMEOUT_MS,
        whileLink: ['open', 'cancel_owed', 'closed']
      })
    try {
      if (movedOn) {
        await call('orchestration.sessionArchiveSupersede', { dispatch: dispatchId, generation })
      }
      await call('orchestration.wakeAnswer', {
        dispatch: dispatchId,
        generation,
        verdict: movedOn ? 'superseded' : 'go',
        // Binds the answer to this hold; a later wake is answered on its own.
        ...(wokeAt ? { wokeAt } : {})
      })
    } catch (error) {
      console.warn('[orchestration] answering a woken worker failed', dispatchId, error)
    }
  }

  /** The old copy answered after its Task moved on: fence and stop it there. */
  private async supersede(event: DispatchLeaseEvent): Promise<void> {
    const { runtime } = this.deps
    const db = runtime.getOrchestrationDb()
    const record = getRemoteDispatch(db, event.dispatchId)
    const link = record ? getRemoteRunLink(db, record.conversation_id) : undefined
    const generation = getTaskMoveGeneration(db, event.taskId)?.generation
    if (!link || generation === undefined) {
      return
    }
    await callRemoteOwnedServer(runtime, link, {
      method: 'orchestration.sessionArchiveSupersede',
      params: { dispatch: event.dispatchId, generation },
      timeoutMs: SUPERSEDE_TIMEOUT_MS,
      whileLink: ['open', 'cancel_owed', 'closed']
    }).catch((error: unknown) =>
      console.warn('[orchestration] stopping a replaced worker failed', event.dispatchId, error)
    )
  }
}

const autoResumes = new WeakMap<OrcaRuntimeService, WorkerAutoResume>()

/** Starts this runtime's auto-resume once its lease monitor exists; a no-op on builds without one. */
export function ensureWorkerAutoResume(runtime: OrcaRuntimeService): void {
  const existing = autoResumes.get(runtime)
  if (existing) {
    existing.start()
    return
  }
  const resume = new WorkerAutoResume({
    runtime,
    setTimer: (run, delayMs) => {
      const handle = setTimeout(run, delayMs)
      handle.unref?.()
      return { cancel: () => clearTimeout(handle) }
    },
    candidates: () => resumeCandidates(runtime)
  })
  autoResumes.set(runtime, resume)
  resume.start()
}

/**
 * Until placement owns the choice: every paired server whose lease is live, or that has no lease
 * (nothing ran there yet). Away, suspect, lost and left servers never take a resume.
 */
async function resumeCandidates(runtime: OrcaRuntimeService): Promise<string[]> {
  const servers = await runtime.listOrchestrationWorkerServers().catch(() => [])
  const states = serverLeaseStates(runtime)
  return servers
    .filter((server) => {
      const state = states.get(server.environmentId)
      return state === undefined || state === 'live'
    })
    .map((server) => server.environmentId)
}

function serverLeaseStates(runtime: OrcaRuntimeService): Map<string, unknown> {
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

function stillLost(runtime: OrcaRuntimeService, dispatchId: string): boolean {
  const lease = federationLeases(runtime)?.getDispatchLease(dispatchId)
  return (
    typeof lease === 'object' &&
    lease !== null &&
    Reflect.get(lease, 'state') === 'lost' &&
    Reflect.get(lease, 'resolution') === null
  )
}
