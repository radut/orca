import { randomUUID } from 'node:crypto'
import type { OrcaRuntimeService } from '../../orca-runtime'
import type { RpcContext } from '../../rpc/core'
import { OrchestrationError } from '../orchestration-error'
import { remoteForwardCallerNamespace } from '../federation/remote-owned/remote-forward-caller'
import { getStoredHost } from '../db/hosts/host-registry-store'
import {
  claimHostJob,
  findHostJobByRequest,
  getHostJob,
  markHostJobCreateSent,
  noteHostJobError,
  updateHostJob,
  type StoredHostJob
} from '../db/hosts/host-job-store'
import {
  COORDINATOR_HOST_ID,
  type WorkWeight
} from '../../../../shared/orchestration/hosts/host-registry-contract'
import type { HostJobShow } from '../../../../shared/orchestration/hosts/host-job-contract'
import {
  HostSelectorError,
  parseHostSelector,
  type HostSelector
} from '../../../../shared/orchestration/hosts/host-selector'
import { placeBySelector } from './host-start-placement'
import { checkStartTarget } from './host-start-target'
import { NO_HOLD } from './host-placement-holds'
import type { OrchestrationWorkerServer } from '../federation/environment-transport'
import type { JobTarget } from './host-job-terminal'
import { JobHostChangedError, jobShellCommand, jobTerminalCalls } from './host-job-terminal'
import {
  checkHostJob,
  followHostJob,
  reconcileHostJobs,
  hostGoneReason,
  settleHostJob,
  type JobStep
} from './host-job-watch'
import {
  failedBeforeSending,
  serverNeverAnswered
} from '../federation/remote-owned/remote-owned-answers'
import { readHostLeases } from './host-lease-states'
import { ensureHostLeases } from './host-liveness-hooks'
import { listRegisteredHosts } from './host-registry'

export type JobStartInput = {
  on: string
  worktree: string
  command: string
  weight?: WorkWeight
  /** The caller's ID for this start; a retry with the same one finds the same job. */
  request: string
  from?: string
}

const OUTPUT_LINES = 40

/** Where the end of the job is told: the starter's session, else its terminal. */
function starterAddress(
  ctx: Pick<RpcContext, 'orchestrationCaller'>,
  from: string | undefined
): string | null {
  const session = ctx.orchestrationCaller?.orcaSessionId
  return session ? `orca_session_id:${session}` : (from ?? null)
}

const LOCAL_TARGET: JobTarget = {
  environmentId: COORDINATOR_HOST_ID,
  peerFingerprint: null,
  pairingRevision: null
}

function serverTarget(server: OrchestrationWorkerServer): JobTarget {
  return {
    environmentId: server.environmentId,
    peerFingerprint: server.peerFingerprint,
    pairingRevision: server.pairingRevision ?? null
  }
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** The host's OS, asking it when the registry has no facts yet: sh is only assumed where known. */
async function hostOs(runtime: OrcaRuntimeService, environmentId: string): Promise<string | null> {
  if (environmentId === COORDINATOR_HOST_ID) {
    return process.platform
  }
  const db = runtime.getOrchestrationDb()
  const known = getStoredHost(db, environmentId)?.facts?.os
  if (known) {
    return known
  }
  await listRegisteredHosts(runtime, { refresh: 'stale' })
  return getStoredHost(db, environmentId)?.facts?.os ?? null
}

function invalid(message: string): OrchestrationError {
  return new OrchestrationError('invalid_argument', `${message} No effects were applied.`, {
    effectsApplied: false
  })
}

/** The host a job goes to, with its pairing, name and hold. */
/** Whether the job's worktree resolves on the host: a worktree lives on one host only. */
async function hasWorktree(
  runtime: OrcaRuntimeService,
  environmentId: string,
  worktree: string
): Promise<boolean> {
  try {
    await (environmentId === COORDINATOR_HOST_ID
      ? runtime.showManagedWorktree(worktree, undefined, { matchFolders: true })
      : runtime.callOrchestrationWorkerServer(
          environmentId,
          'worktree.show',
          { worktree, matchFolderWorkspaces: true },
          5_000
        ))
    return true
  } catch {
    return false
  }
}

/** The host a job goes to, with its pairing, name and hold: for a selector, the best host where
 *  the worktree is. */
async function placeJob(
  runtime: OrcaRuntimeService,
  on: string,
  weight: WorkWeight,
  worktree: string
) {
  let selector: HostSelector
  try {
    selector = parseHostSelector(on)
  } catch (error) {
    throw error instanceof HostSelectorError ? invalid(`--on ${on}: ${error.message}`) : error
  }
  if (selector.kind === 'host' && selector.name === COORDINATOR_HOST_ID) {
    return { ...LOCAL_TARGET, name: COORDINATOR_HOST_ID, release: NO_HOLD }
  }
  if (selector.kind === 'host') {
    const server = await checkStartTarget(runtime, selector.name, {})
    return { ...serverTarget(server), name: server.name, release: NO_HOLD }
  }
  const { pin, release } = await placeBySelector(
    runtime,
    selector,
    weight,
    null,
    undefined,
    (env) => hasWorktree(runtime, env, worktree)
  )
  if (pin.environmentId === COORDINATOR_HOST_ID) {
    return { ...LOCAL_TARGET, name: COORDINATOR_HOST_ID, release }
  }
  try {
    const server = await checkStartTarget(runtime, pin.environmentId, { pin })
    return { ...serverTarget(server), name: server.name, release }
  } catch (error) {
    release()
    throw error
  }
}

/**
 * Creates the job's terminal. A create is sent at most once per job: when an earlier send's
 * outcome is unknown (no answer, or a restart before it was recorded) the job is left uncertain,
 * since the command may have run and ended there, and nothing is sent again. Only a send that
 * provably never left is tried again. The host is re-checked (left, lost, re-paired) first.
 */
async function launchHostJob(runtime: OrcaRuntimeService, job: StoredHostJob): Promise<JobStep> {
  const db = runtime.getOrchestrationDb()
  if (job.createSent) {
    settleHostJob(runtime, job.jobId, {
      state: 'uncertain',
      error: `Its start on ${job.hostName} was sent but never confirmed; check the host's terminals before starting it again.`
    })
    return 'settled'
  }
  const gone = hostGoneReason(runtime, job)
  if (gone) {
    settleHostJob(runtime, job.jobId, { state: 'lost', error: gone })
    return 'settled'
  }
  const command = jobShellCommand(job.command, await hostOs(runtime, job.environmentId))
  if (command === null) {
    settleHostJob(runtime, job.jobId, {
      state: 'failed',
      error: `${job.hostName} has no known sh.`
    })
    return 'settled'
  }
  markHostJobCreateSent(db, job.jobId, true)
  try {
    const terminal = await jobTerminalCalls(runtime, job).create({
      worktree: job.worktree,
      command,
      title: `job: ${job.command}`.slice(0, 60),
      jobId: job.jobId
    })
    const lease = readHostLeases(runtime).get(job.environmentId)
    updateHostJob(db, job.jobId, {
      state: 'running',
      terminal,
      hostIncarnation: lease?.hostIncarnation ?? null
    })
    ensureHostLeases(runtime)
    return 'ongoing'
  } catch (error) {
    return settleFailedCreate(runtime, job, error)
  }
}

/** A failed create: unsent is retried, answered is failed, anything else is uncertain. */
function settleFailedCreate(
  runtime: OrcaRuntimeService,
  job: StoredHostJob,
  error: unknown
): JobStep {
  const db = runtime.getOrchestrationDb()
  if (error instanceof JobHostChangedError) {
    settleHostJob(runtime, job.jobId, { state: 'lost', error: error.message })
    return 'settled'
  }
  if (job.environmentId !== COORDINATOR_HOST_ID && failedBeforeSending(error)) {
    markHostJobCreateSent(db, job.jobId, false)
    noteHostJobError(db, job.jobId, errorText(error))
    return 'failed'
  }
  const answered = job.environmentId === COORDINATOR_HOST_ID || !serverNeverAnswered(error)
  settleHostJob(runtime, job.jobId, {
    state: answered ? 'failed' : 'uncertain',
    error: errorText(error)
  })
  return 'settled'
}

/** Open jobs from before (a restart, an unanswered start) are settled or followed first. */
export function reconcileJobs(runtime: OrcaRuntimeService): Promise<void> {
  return reconcileHostJobs(runtime, launchHostJob)
}

/**
 * Runs a command in a terminal on a placed host (arch §5.11.2 "command job"): same selectors and
 * filters as a worker start, no agent, so no login is needed there. sh runs the command in place
 * of the host's shell, so the terminal's exit is the job's.
 */
export async function startHostJob(
  runtime: OrcaRuntimeService,
  input: JobStartInput,
  ctx: Pick<RpcContext, 'orchestrationCaller' | 'orchestrationCompatibilityEvidence'>
): Promise<HostJobShow> {
  const db = runtime.getOrchestrationDb()
  const requestKey = `${remoteForwardCallerNamespace(runtime, ctx, input.from)}:${input.request}`
  const earlier = findHostJobByRequest(db, requestKey)
  if (earlier) {
    return showHostJob(runtime, earlier.jobId, 0)
  }
  await reconcileJobs(runtime)
  const placed = await placeJob(runtime, input.on, input.weight ?? 'heavy', input.worktree)
  let claimed: ReturnType<typeof claimHostJob>
  try {
    if (jobShellCommand(input.command, await hostOs(runtime, placed.environmentId)) === null) {
      throw invalid(`${placed.name} is not known to run sh (Windows hosts are not supported yet).`)
    }
    claimed = claimHostJob(db, requestKey, {
      jobId: `job_${randomUUID().replaceAll('-', '').slice(0, 12)}`,
      environmentId: placed.environmentId,
      peerFingerprint: placed.peerFingerprint,
      pairingRevision: placed.pairingRevision,
      hostName: placed.name,
      notifyTo: starterAddress(ctx, input.from),
      worktree: input.worktree,
      command: input.command
    })
  } finally {
    // The job row now counts as the host's load, or nothing was recorded.
    placed.release()
  }
  if (claimed.created) {
    await launchHostJob(runtime, claimed.job)
    followHostJob(runtime, claimed.job.jobId, launchHostJob)
  }
  return showHostJob(runtime, claimed.job.jobId, 0)
}

/** The job's state and its last output lines, waiting up to waitMs for it to end. */
export async function showHostJob(
  runtime: OrcaRuntimeService,
  jobId: string,
  waitMs: number,
  lines: number = OUTPUT_LINES
): Promise<HostJobShow> {
  const db = runtime.getOrchestrationDb()
  const job = getHostJob(db, jobId)
  if (!job) {
    throw new OrchestrationError('not_found', `No job ${jobId}.`)
  }
  await (job.state === 'starting'
    ? launchHostJob(runtime, job)
    : checkHostJob(runtime, job, waitMs))
  const now = getHostJob(db, jobId) ?? job
  const output = now.terminal
    ? await jobTerminalCalls(runtime, now)
        .tail(now.terminal, lines)
        .catch(() => null)
    : null
  const {
    peerFingerprint: _fingerprint,
    pairingRevision: _revision,
    hostIncarnation: _incarnation,
    notifyTo: _notifyTo,
    createSent: _createSent,
    ...shown
  } = now
  return { job: shown, output }
}
