import type { OrcaRuntimeService } from '../../orca-runtime'
import {
  getHostJob,
  listOpenHostJobs,
  noteHostJobError,
  updateHostJob,
  type StoredHostJob
} from '../db/hosts/host-job-store'
import { readHostLeaseStates } from './host-lease-states'
import { JobHostChangedError, jobTerminalCalls } from './host-job-terminal'

// One wait on the host at a time, renewed until the job ends.
const WAIT_SLICE_MS = 10 * 60_000
const RETRY_MIN_MS = 15_000
const RETRY_MAX_MS = 5 * 60_000

type Launch = (runtime: OrcaRuntimeService, job: StoredHostJob) => Promise<void>

const watched = new Set<string>()

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms).unref?.())
}

/** Settles the job as lost when its host left or was lost; true when it did. */
function settleIfHostGone(runtime: OrcaRuntimeService, job: StoredHostJob): boolean {
  const lease = readHostLeaseStates(runtime).get(job.environmentId)
  if (lease !== 'lost' && lease !== 'left') {
    return false
  }
  updateHostJob(runtime.getOrchestrationDb(), job.jobId, {
    state: 'lost',
    error: `${job.hostName} is ${lease}`
  })
  return true
}

/**
 * Checks once whether the running job ended and records it. Errors other than a changed host are
 * noted and left for the next check: an unanswered host is not a finished job.
 */
export async function checkHostJob(
  runtime: OrcaRuntimeService,
  job: StoredHostJob,
  waitMs: number
): Promise<void> {
  const db = runtime.getOrchestrationDb()
  if (job.state !== 'running' || !job.terminal || settleIfHostGone(runtime, job)) {
    return
  }
  try {
    const exit = await jobTerminalCalls(runtime, job).waitExit(job.terminal, Math.max(1, waitMs))
    if (exit.exited) {
      updateHostJob(db, job.jobId, { state: 'exited', exitCode: exit.exitCode })
    }
  } catch (error) {
    if (error instanceof JobHostChangedError) {
      updateHostJob(db, job.jobId, { state: 'lost', error: error.message })
    } else {
      noteHostJobError(db, job.jobId, errorText(error))
    }
  }
}

/** Follows a running job until it ends, so its host's load drops without anyone asking. */
function watchHostJob(runtime: OrcaRuntimeService, jobId: string): void {
  if (watched.has(jobId)) {
    return
  }
  watched.add(jobId)
  void (async () => {
    let retryMs = RETRY_MIN_MS
    for (;;) {
      const job = getHostJob(runtime.getOrchestrationDb(), jobId)
      if (!job || job.state !== 'running') {
        return
      }
      const before = job.error
      await checkHostJob(runtime, job, WAIT_SLICE_MS)
      const after = getHostJob(runtime.getOrchestrationDb(), jobId)
      if (after?.state === 'running' && after.error !== null && after.error !== before) {
        await pause(retryMs)
        retryMs = Math.min(retryMs * 2, RETRY_MAX_MS)
      } else {
        retryMs = RETRY_MIN_MS
      }
    }
  })()
    .catch((error) => console.warn('[orchestration] Job watch failed:', error))
    .finally(() => watched.delete(jobId))
}

const reconciled = new Set<string>()

/**
 * Brings this process's view of open jobs up to date once per job: a start that never answered is
 * tried again (the create is keyed by the job ID, so it never runs twice), a running job is checked
 * now and then followed. Placement awaits this, so a finished job never holds a host's place.
 */
export async function reconcileHostJobs(
  runtime: OrcaRuntimeService,
  launch: Launch
): Promise<void> {
  const open = listOpenHostJobs(runtime.getOrchestrationDb()).filter(
    (job) => !reconciled.has(job.jobId)
  )
  await Promise.all(
    open.map(async (job) => {
      reconciled.add(job.jobId)
      await (job.state === 'starting' ? launch(runtime, job) : checkHostJob(runtime, job, 1))
      const now = getHostJob(runtime.getOrchestrationDb(), job.jobId)
      if (now?.state === 'running') {
        watchHostJob(runtime, job.jobId)
      }
    })
  )
}

export function followHostJob(runtime: OrcaRuntimeService, jobId: string): void {
  reconciled.add(jobId)
  watchHostJob(runtime, jobId)
}
