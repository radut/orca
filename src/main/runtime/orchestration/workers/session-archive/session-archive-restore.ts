import type { OrcaRuntimeService } from '../../../orca-runtime'
import { OrchestrationError } from '../../orchestration-error'
import type { RuntimeRepoSelector } from '../../../workspaces/catalog/runtime-repo-selector'
import { restoreWorktreeRepo } from './session-archive-git'
import type { SessionArchiveManifest } from './session-archive-manifest'
import { dispatchArchiveDir, openSessionArchiveRoot, readLatestTurn } from './session-archive-store'
import { restoreTranscript, type AgentHistoryRoots } from './session-archive-transcript'

export type SessionArchiveRestoreRuntime = Pick<OrcaRuntimeService, 'createManagedWorktree'>

export type RestoredSession = {
  worktreeId: string
  cwd: string
  manifest: SessionArchiveManifest
  transcriptPath: string
}

/**
 * Rebuilds a worker's place on this host from its archived turn: a new worktree on the archived
 * branch with its uncommitted work, and the agent's transcript where this host's agent resumes it.
 * The worktree is always a fresh one, so the hard reset below never touches anyone's work.
 */
export async function restoreSessionArchive(args: {
  runtime: SessionArchiveRestoreRuntime
  userDataPath: string
  roots: AgentHistoryRoots
  repoSelector: RuntimeRepoSelector
  taskId: string
  dispatchId: string
  /** The home's generation for this move; an archive packed under a later one is someone else's. */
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
  if (manifest.generation > args.generation) {
    throw new OrchestrationError(
      'consumer_fenced',
      `Dispatch ${args.dispatchId} was archived under a later move than this one. No effects were applied.`,
      { effectsApplied: false }
    )
  }
  const created = await args.runtime.createManagedWorktree({
    repoSelector: args.repoSelector,
    name: args.worktreeName,
    // The branch is moved to the archived head below; the base only has to exist here.
    ...(manifest.repo.base.ref ? { baseBranch: manifest.repo.base.ref } : {}),
    ...(manifest.repo.branch ? { branchNameOverride: manifest.repo.branch } : {}),
    runHooks: false,
    setupDecision: 'run',
    activate: false,
    lineage: { noParent: true }
  })
  const worktreeId = created.worktree.id
  const cwd = created.worktree.path
  await restoreWorktreeRepo(cwd, dir, manifest.repo)
  const transcriptPath = await restoreTranscript({
    turnDir: dir,
    roots: args.roots,
    transcript: manifest.transcript,
    targetCwd: cwd
  })
  return { worktreeId, cwd, manifest, transcriptPath }
}
