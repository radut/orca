import type { OrcaRuntimeService } from '../../../orca-runtime'
import { OrchestrationError } from '../../orchestration-error'
import type { RuntimeRepoSelector } from '../../../workspaces/catalog/runtime-repo-selector'
import { applySnapshot, prepareRestoreBranch } from './session-archive-git'
import {
  SESSION_ARCHIVE_BUNDLE_FILE,
  type SessionArchiveManifest
} from './session-archive-manifest'
import { dispatchArchiveDir, openSessionArchiveRoot, readLatestTurn } from './session-archive-store'
import { restoreTranscript, type AgentHistoryRoots } from './session-archive-transcript'

export type SessionArchiveRestoreRuntime = Pick<
  OrcaRuntimeService,
  'createManagedWorktree' | 'showRepo'
>

export type RestoredSession = {
  worktreeId: string
  cwd: string
  branch: string
  manifest: SessionArchiveManifest
  transcriptPath: string
}

/**
 * Rebuilds a worker's place on this host from its newest whole archived turn: a new branch at the
 * archived head, a new worktree on it (setup runs on that tree), the uncommitted work laid back,
 * and the agent's transcript where this host's agent resumes it.
 */
export async function restoreSessionArchive(args: {
  runtime: SessionArchiveRestoreRuntime
  userDataPath: string
  roots: AgentHistoryRoots
  /** The project here; the one the worker was started with when not given. */
  repoSelector: RuntimeRepoSelector | undefined
  taskId: string
  dispatchId: string
  /** The home's generation for this placement; an archive packed under a later one is someone else's. */
  generation: number
  worktreeName: string
}): Promise<RestoredSession> {
  const root = await openSessionArchiveRoot(args.userDataPath)
  const latest = await readLatestTurn(dispatchArchiveDir(root, args.taskId, args.dispatchId))
  if (!latest) {
    throw new OrchestrationError(
      'session_archive_missing',
      `No whole archived turn of Dispatch ${args.dispatchId} is reachable from this server's session archive. No effects were applied.`,
      { effectsApplied: false }
    )
  }
  const { manifest, dir } = latest
  refuseForeignTurn(manifest, args)
  const repoSelector = args.repoSelector ?? manifest.repoSelector
  if (!repoSelector) {
    throw new OrchestrationError(
      'invalid_argument',
      `The archived worker names no project; pass --repo for Dispatch ${args.dispatchId}. No effects were applied.`,
      { effectsApplied: false }
    )
  }
  const repo = await args.runtime.showRepo(repoSelector)
  const branch = await prepareRestoreBranch(repo.path, dir, manifest.repo, args.worktreeName)
  const created = await args.runtime.createManagedWorktree({
    repoSelector,
    name: args.worktreeName,
    branchNameOverride: branch,
    // The branch was made at the archived head above; the worktree opens it as it is.
    branchIntent: 'open-existing-v2',
    runHooks: false,
    setupDecision: 'run',
    activate: false,
    lineage: { noParent: true }
  })
  const cwd = created.worktree.path
  await applySnapshot(cwd, manifest.repo)
  const transcriptPath = await restoreTranscript({
    turnDir: dir,
    roots: args.roots,
    manifest,
    targetCwd: cwd
  })
  return { worktreeId: created.worktree.id, cwd, branch, manifest, transcriptPath }
}

/** The turn must be the one asked for, under a generation not newer than this placement's, whole. */
function refuseForeignTurn(
  manifest: SessionArchiveManifest,
  request: { taskId: string; dispatchId: string; generation: number }
): void {
  const listed = new Set(manifest.files.map((file) => file.path))
  const mismatch =
    manifest.taskId !== request.taskId ||
    manifest.dispatchId !== request.dispatchId ||
    (manifest.repo.bundled && !listed.has(SESSION_ARCHIVE_BUNDLE_FILE))
  if (mismatch) {
    throw new OrchestrationError(
      'session_archive_missing',
      `The archived turn found for Dispatch ${request.dispatchId} is not its own or is incomplete. No effects were applied.`,
      { effectsApplied: false }
    )
  }
  if (manifest.generation > request.generation) {
    throw new OrchestrationError(
      'consumer_fenced',
      `Dispatch ${request.dispatchId} was archived under a later move than this one. No effects were applied.`,
      { effectsApplied: false }
    )
  }
}
