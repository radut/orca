import { getAppEnvironment } from '../../../../../../../shared/app-lifecycle/app-environment'
import { getConnectionExecutionHostId } from '../../../../../../../shared/execution-host/execution-host'
import { isTuiAgent } from '../../../../../../../shared/agent-launch/catalog/tui-agent-config'
import type { OrcaRuntimeService } from '../../../../../orca-runtime'
import type { OrchestrationDb } from '../../../../../orchestration/db/orchestration-db'
import type { WorkerResumeSession } from '../../../../../orchestration/db/dispatch-context/worker-follow-up-lineage'
import { recordSessionArchiveDispatch } from '../../../../../orchestration/db/session-archive/session-archive-records'
import { OrchestrationError } from '../../../../../orchestration/orchestration-error'
import { restoreSessionArchive } from '../../../../../orchestration/workers/session-archive/session-archive-restore'
import { transcriptReplay } from '../../../../../orchestration/workers/session-archive/session-archive-replay'
import { agentHistoryRoots } from '../../../../../orchestration/workers/session-archive/worker-turn-archiving'
import type { SessionArchiveManifest } from '../../../../../orchestration/workers/session-archive/session-archive-manifest'
import { reopenWorkerTerminal, type ReopenedWorker } from '../follow-up/worker-follow-up-placement'
import type { WorkerStartInput } from './worker-start-input'

/** A start continuing an archived worker: its conversation, and what its Task carries in each case. */
export type ArchivedWorkerResume = {
  session: WorkerResumeSession
  generation: number
  /** Appended to the Task when the conversation resumes: where it is now, and what it had not read. */
  movedNotice: string
  /** Appended instead when the agent cannot resume and a fresh one starts. */
  replay: string
  /** The branch the restored worktree is on: the archived one, or `<it>-resumed-<n>` when taken. */
  branch: string
  /** The project selector, kept with the new attempt so its own archives name it for a later move. */
  repoSelector: string | null
}

/** A resumed start names the branch it continues on, so its pushes can be bound to it. */
export function withRestoredBranch(receipt: unknown, branch: string | undefined): unknown {
  return branch && receipt && typeof receipt === 'object'
    ? { ...receipt, restoredBranch: branch }
    : receipt
}

/**
 * `resumeFrom`: restores the archived turn into a new worktree here and points the start at it. The
 * worktree is created before the Dispatch, as `--worktree id:` names an existing one.
 */
export async function withArchiveResume<T extends WorkerStartInput>(
  runtime: Pick<OrcaRuntimeService, 'createManagedWorktree' | 'showRepo'>,
  params: T
): Promise<T> {
  const from = params.resumeFrom
  if (!from) {
    return params
  }
  // Only the start of that archive's own Task, retrying that Dispatch, may restore it.
  const taskOfStart = params.adoptTaskId ?? params.task
  if (taskOfStart !== from.taskId || (params.retryOf && params.retryOf !== from.dispatchId)) {
    throw new OrchestrationError(
      'invalid_argument',
      'resumeFrom must name the archive of the Task this start continues. No effects were applied.',
      { effectsApplied: false }
    )
  }
  const restored = await restoreSessionArchive({
    runtime,
    userDataPath: getAppEnvironment().getPath('userData'),
    roots: agentHistoryRoots(),
    repoSelector: params.repo,
    taskId: from.taskId,
    dispatchId: from.dispatchId,
    generation: from.generation,
    worktreeName: params.name ?? `resume-${from.dispatchId}`,
    acceptsAgent: isTuiAgent
  })
  const { manifest } = restored
  if (!isTuiAgent(manifest.launch.agent)) {
    throw new OrchestrationError(
      'worker_agent_unavailable',
      `The archived worker ran ${manifest.launch.agent}, which this server cannot resume.`
    )
  }
  const session: WorkerResumeSession = {
    agent: manifest.launch.agent,
    providerSession: {
      key: manifest.providerSessionKey,
      id: manifest.providerSessionId,
      cwd: restored.cwd,
      transcriptPath: restored.transcriptPath
    },
    captureHostId: getConnectionExecutionHostId(null)
  }
  return {
    ...params,
    worktree: `id:${restored.worktreeId}`,
    // The worktree exists now: a project selector would read as a creation option.
    repo: undefined,
    agent: params.agent ?? manifest.launch.agent,
    archivedResume: {
      session,
      generation: from.generation,
      movedNotice: movedNotice(manifest, restored.cwd, restored.branch),
      replay: await transcriptReplay(restored.transcriptPath),
      branch: restored.branch,
      repoSelector: params.repo ?? manifest.repoSelector
    }
  }
}

/** Brings the archived conversation back in the restored worktree; null lets a fresh agent start. */
export async function reopenArchivedWorker(
  runtime: Pick<OrcaRuntimeService, 'resumeAgentSessionInWorkspace'>,
  db: OrchestrationDb,
  args: { params: WorkerStartInput; dispatchId: string; taskId: string; worktreeId: string }
): Promise<ReopenedWorker | null | undefined> {
  const resume = args.params.archivedResume
  if (!resume) {
    return undefined
  }
  // The new attempt archives its own turns under the generation that placed it here.
  recordSessionArchiveDispatch(
    db,
    args.dispatchId,
    args.taskId,
    resume.generation,
    resume.repoSelector
  )
  return reopenWorkerTerminal(runtime, args.worktreeId, resume.session, args.dispatchId)
}

/** What the archived worker's Task carries once placed here. */
export function archivedResumeSpec(
  resume: ArchivedWorkerResume | undefined,
  reopened: boolean
): string | undefined {
  if (!resume) {
    return undefined
  }
  return reopened
    ? resume.movedNotice
    : `${resume.movedNotice}\n\nYour earlier conversation could not be resumed here. Its last messages:\n\n${resume.replay}`
}

function movedNotice(manifest: SessionArchiveManifest, cwd: string, branch: string): string {
  const parts = [
    `You were moved to another computer and continue the same work in ${cwd}, on branch ${branch} with your uncommitted changes.`
  ]
  parts.push(
    'Git-ignored files (dependencies, build output, local config) were not moved: run the project setup again if you need them.'
  )
  if (manifest.repo.uncarried.length > 0) {
    parts.push(`Not carried over: ${manifest.repo.uncarried.join('; ')}.`)
  }
  if (manifest.repo.excluded.length > 0) {
    parts.push(
      `These untracked files stayed behind and are missing here: ${manifest.repo.excluded.join(', ')}.`
    )
  }
  if (manifest.unsentMail.length > 0) {
    parts.push(
      `Mail you had not read yet (ids ${manifest.unsentMail.map((mail) => mail.id).join(', ')}):\n${manifest.unsentMail
        .map((mail) => `- ${mail.subject}: ${mail.body}`)
        .join('\n')}`
    )
  }
  return parts.join('\n\n')
}
