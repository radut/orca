import { rm } from 'node:fs/promises'
import { isAbsolute, resolve } from 'node:path'
import { gitExecFileAsync } from '../../git/command-runner/git-exec-file'
import type { SpaceReclaimApplyResult } from '../../../shared/workspace-disk-space/space-reclaim-types'
import { SPACE_RECLAIM_SAFE_GIT_ARGS, probeSpaceReclaimGit } from './space-reclaim-git-probe'
import { takeSpaceReclaimPlan, type SpaceReclaimPlan } from './space-reclaim-plan'

function failed(error: unknown): SpaceReclaimApplyResult {
  return {
    ok: false,
    reason: 'failed',
    message: error instanceof Error ? error.message : String(error)
  }
}

/** Fresh proof at removal time: the scan's verdict may be minutes old. */
async function refuseIfWorkAtRisk(
  path: string,
  wholeRepo = false
): Promise<SpaceReclaimApplyResult | null> {
  const git = await probeSpaceReclaimGit(path, undefined, { wholeRepo })
  if (git.dirty === false && git.unpushedCommits === 0) {
    return null
  }
  return {
    ok: false,
    reason: 'has-work',
    message:
      git.dirty === null || git.unpushedCommits === null
        ? 'Git could not confirm this checkout is clean and pushed.'
        : git.dirty
          ? 'This checkout has uncommitted changes.'
          : 'This checkout has commits no remote has.'
  }
}

async function gitCommonDir(worktreePath: string): Promise<string> {
  const { stdout } = await gitExecFileAsync(
    [...SPACE_RECLAIM_SAFE_GIT_ARGS, 'rev-parse', '--git-common-dir'],
    {
      cwd: worktreePath
    }
  )
  const dir = stdout.trim()
  return isAbsolute(dir) ? dir : resolve(worktreePath, dir)
}

/** Runs one planned removal; never forces git, and rechecks git state just before it. */
export async function applySpaceReclaimPlan(
  plan: SpaceReclaimPlan
): Promise<SpaceReclaimApplyResult> {
  const { removal, candidate } = plan
  try {
    switch (removal.kind) {
      case 'none':
        return { ok: false, reason: 'not-found', message: 'Nothing to remove here.' }
      case 'git-worktree': {
        const atRisk = await refuseIfWorkAtRisk(removal.worktreePath)
        if (atRisk) {
          return atRisk
        }
        // Run from the shared git dir: a worktree cannot remove itself from inside.
        const cwd =
          removal.gitCwd === removal.worktreePath
            ? await gitCommonDir(removal.worktreePath)
            : removal.gitCwd
        // No --force: git itself refuses a checkout with changes or untracked files.
        await gitExecFileAsync(
          [...SPACE_RECLAIM_SAFE_GIT_ARGS, 'worktree', 'remove', removal.worktreePath],
          {
            cwd
          }
        )
        return { ok: true, freedBytes: candidate.sizeBytes }
      }
      case 'clone': {
        const atRisk = await refuseIfWorkAtRisk(removal.path, true)
        if (atRisk) {
          return atRisk
        }
        await rm(removal.path, { recursive: true })
        return { ok: true, freedBytes: candidate.sizeBytes }
      }
      case 'folder':
        await rm(removal.path, { recursive: true })
        return { ok: true, freedBytes: candidate.sizeBytes }
      case 'paths':
        for (const path of removal.paths) {
          await rm(path, { recursive: true, force: true })
        }
        return { ok: true, freedBytes: candidate.sizeBytes }
    }
  } catch (error) {
    return failed(error)
  }
}

/** Applies a candidate from this host's last scan; ids a scan never offered are refused. */
export async function applySpaceReclaimCandidate(
  candidateId: string
): Promise<SpaceReclaimApplyResult> {
  const plan = takeSpaceReclaimPlan(candidateId)
  if (!plan || plan.candidate.action === null || plan.candidate.action === 'remove-worktree') {
    return { ok: false, reason: 'not-found', message: 'Scan again: this item is no longer listed.' }
  }
  return applySpaceReclaimPlan(plan)
}
