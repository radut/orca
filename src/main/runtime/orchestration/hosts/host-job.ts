import { randomUUID } from 'node:crypto'
import type { OrcaRuntimeService } from '../../orca-runtime'
import type { RpcContext } from '../../rpc/core'
import { OrchestrationError } from '../orchestration-error'
import { remoteForwardCallerNamespace } from '../federation/remote-owned/remote-forward-caller'
import { claimHostJob, findHostJobByRequest, getHostJob } from '../db/hosts/host-job-store'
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
import { placeOnNamedHost } from './host-worker-start-placement'
import { workNeeds } from '../../../../shared/orchestration/hosts/host-resources-contract'
import { checkStartTarget } from './host-start-target'
import type { OrchestrationWorkerServer } from '../federation/environment-transport'
import type { JobTarget } from './host-job-terminal'
import { jobShellCommand, jobTerminalCalls } from './host-job-terminal'
import { checkHostJob, followHostJob, reconcileHostJobs } from './host-job-watch'
import { hostOs, unknownHostOsReason, launchHostJob } from './host-job-launch'

export type JobStartInput = {
  on: string
  worktree: string
  command: string
  weight?: WorkWeight
  /** The host repo the job fetches through the relay (linked with host-repo-link); none without. */
  repo?: string
  /** How long a job on a full pool waits for room (ms). */
  queueMs?: number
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

function invalid(message: string): OrchestrationError {
  return new OrchestrationError('invalid_argument', `${message} No effects were applied.`, {
    effectsApplied: false
  })
}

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
  worktree: string,
  wait: { key: string; queueMs: number }
) {
  let selector: HostSelector
  try {
    selector = parseHostSelector(on)
  } catch (error) {
    throw error instanceof HostSelectorError ? invalid(`--on ${on}: ${error.message}`) : error
  }
  // A job named to one host still needs room there (its cap, worker budget, RAM, disk), held
  // until the job is recorded, as a named worker start does.
  const named = (environmentId: string, name: string) =>
    placeOnNamedHost(runtime, {
      environmentId,
      name,
      weight,
      needs: workNeeds({ weight }),
      key: wait.key,
      waitMs: wait.queueMs,
      projectKeys: []
    })
  if (selector.kind === 'host' && selector.name === COORDINATOR_HOST_ID) {
    const { release } = await named(COORDINATOR_HOST_ID, COORDINATOR_HOST_ID)
    return { ...LOCAL_TARGET, name: COORDINATOR_HOST_ID, release }
  }
  if (selector.kind === 'host') {
    const server = await checkStartTarget(runtime, selector.name, {})
    const { release } = await named(server.environmentId, server.name)
    return { ...serverTarget(server), name: server.name, release }
  }
  const { pin, release } = await placeBySelector(runtime, {
    selector,
    weight,
    needs: workNeeds({ weight }),
    locality: {},
    agent: null,
    key: wait.key,
    accepts: (env) => hasWorktree(runtime, env, worktree),
    waitMs: wait.queueMs
  })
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
  const placed = await placeJob(runtime, input.on, input.weight ?? 'heavy', input.worktree, {
    key: requestKey,
    queueMs: input.queueMs ?? 0
  })
  let claimed: ReturnType<typeof claimHostJob>
  try {
    const os = await hostOs(runtime, placed.environmentId)
    if (os === null) {
      const reason = await unknownHostOsReason(runtime, placed.environmentId)
      throw invalid(`${placed.name}'s platform is unknown: ${reason}.`)
    }
    if (jobShellCommand(input.command, os) === null) {
      throw invalid(`${placed.name} is not known to run sh (Windows hosts are not supported yet).`)
    }
    claimed = claimHostJob(db, requestKey, {
      jobId: `job_${randomUUID().replaceAll('-', '').slice(0, 12)}`,
      environmentId: placed.environmentId,
      peerFingerprint: placed.peerFingerprint,
      pairingRevision: placed.pairingRevision,
      hostName: placed.name,
      notifyTo: starterAddress(ctx, input.from),
      hostRepo: input.repo ?? null,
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
