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
  updateHostJob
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
import { readHostLeaseStates } from './host-lease-states'
import { jobShellCommand, jobTerminalCalls } from './host-job-terminal'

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

function invalid(message: string): OrchestrationError {
  return new OrchestrationError('invalid_argument', `${message} No effects were applied.`, {
    effectsApplied: false
  })
}

/** The host a job goes to, with its pairing, name and hold. */
async function placeJob(runtime: OrcaRuntimeService, on: string, weight: WorkWeight) {
  let selector: HostSelector
  try {
    selector = parseHostSelector(on)
  } catch (error) {
    throw error instanceof HostSelectorError ? invalid(`--on ${on}: ${error.message}`) : error
  }
  if (selector.kind === 'host' && selector.name === COORDINATOR_HOST_ID) {
    return {
      environmentId: COORDINATOR_HOST_ID,
      peerFingerprint: null,
      name: COORDINATOR_HOST_ID,
      release: NO_HOLD
    }
  }
  if (selector.kind === 'host') {
    const server = await checkStartTarget(runtime, selector.name, {})
    return { ...server, release: NO_HOLD }
  }
  const { pin, release } = await placeBySelector(runtime, selector, weight, null, undefined)
  if (pin.environmentId === COORDINATOR_HOST_ID) {
    return { ...pin, name: COORDINATOR_HOST_ID, release }
  }
  try {
    const server = await checkStartTarget(runtime, pin.environmentId, { pin })
    return { ...pin, name: server.name, release }
  } catch (error) {
    release()
    throw error
  }
}

/**
 * Runs a command in a terminal on a placed host (arch §5.11.2 "command job"): same selectors and
 * filters as a worker start, no agent, so no login is needed there. The shell exits with the
 * command, so the terminal's exit is the job's.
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
  const placed = await placeJob(runtime, input.on, input.weight ?? 'heavy')
  let claimed: ReturnType<typeof claimHostJob>
  try {
    const os =
      placed.environmentId === COORDINATOR_HOST_ID
        ? process.platform
        : (getStoredHost(db, placed.environmentId)?.facts?.os ?? null)
    const command = jobShellCommand(input.command, os)
    if (command === null) {
      throw invalid(`Command jobs on Windows hosts are not supported yet (${placed.name}).`)
    }
    claimed = claimHostJob(db, requestKey, {
      jobId: `job_${randomUUID().replaceAll('-', '').slice(0, 12)}`,
      environmentId: placed.environmentId,
      peerFingerprint: placed.peerFingerprint,
      hostName: placed.name,
      worktree: input.worktree,
      command: input.command
    })
    if (claimed.created) {
      try {
        const terminal = await jobTerminalCalls(runtime, placed.environmentId).create({
          worktree: input.worktree,
          command,
          title: `job: ${input.command}`.slice(0, 60),
          jobId: claimed.job.jobId
        })
        updateHostJob(db, claimed.job.jobId, { state: 'running', terminal })
      } catch (error) {
        updateHostJob(db, claimed.job.jobId, {
          state: 'failed',
          error: error instanceof Error ? error.message : String(error)
        })
      }
    }
  } finally {
    // The job row now counts as the host's load, or the start failed.
    placed.release()
  }
  return showHostJob(runtime, claimed.job.jobId, 0)
}

/** The job's state and its last output lines, waiting up to waitMs for it to end. */
export async function showHostJob(
  runtime: OrcaRuntimeService,
  jobId: string,
  waitMs: number
): Promise<HostJobShow> {
  const db = runtime.getOrchestrationDb()
  const job = getHostJob(db, jobId)
  if (!job) {
    throw new OrchestrationError('not_found', `No job ${jobId}.`)
  }
  if (job.state === 'running' && job.terminal) {
    const lease = readHostLeaseStates(runtime).get(job.environmentId)
    if (lease === 'lost' || lease === 'left') {
      updateHostJob(db, jobId, { state: 'lost', error: `${job.hostName} is ${lease}` })
    } else {
      try {
        const exit = await jobTerminalCalls(runtime, job.environmentId).waitExit(
          job.terminal,
          Math.max(1, waitMs)
        )
        if (exit.exited) {
          updateHostJob(db, jobId, { state: 'exited', exitCode: exit.exitCode })
        }
      } catch {
        // The host did not answer: the job stays running until it does or its lease is lost.
      }
    }
  }
  const output = job.terminal
    ? await jobTerminalCalls(runtime, job.environmentId)
        .tail(job.terminal, OUTPUT_LINES)
        .catch(() => null)
    : null
  return { job: getHostJob(db, jobId) ?? job, output }
}
