import type { AiReviewRange } from '../../shared/ai-review/ai-review-types'
import type { DiffReviewScope } from '../../shared/file-review/diff-comment-types'
import { gitExecFileAsync } from '../git/command-runner/git-exec-file'
import type { GitRuntimeOptions } from '../git/command-runner/git-runtime-options'
import { getBranchCompare } from '../git/source-control/comparisons/branch-compare'

const PATCH_MAX_BUFFER = 64 * 1024 * 1024
const DIFF_FLAGS = ['--no-color', '--no-ext-diff', '--find-renames']

export type AiReviewDiff = {
  files: string[]
  untracked: string[]
  patch: string
  /** Branch findings belong to the branch diff; uncommitted ones show for staged and unstaged files alike. */
  scope?: DiffReviewScope
}

export class AiReviewDiffError extends Error {}

function lines(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
}

async function git(cwd: string, args: string[], options: GitRuntimeOptions): Promise<string> {
  const { stdout } = await gitExecFileAsync(args, {
    cwd,
    ...options,
    maxBuffer: PATCH_MAX_BUFFER,
    admissionTier: 'interactive'
  })
  return stdout
}

async function hasHead(cwd: string, options: GitRuntimeOptions): Promise<boolean> {
  try {
    await git(cwd, ['rev-parse', '--verify', '--quiet', 'HEAD'], options)
    return true
  } catch {
    return false
  }
}

async function uncommittedDiff(cwd: string, options: GitRuntimeOptions): Promise<AiReviewDiff> {
  // An unborn branch has no HEAD; its staged index is the whole change.
  const base = (await hasHead(cwd, options)) ? ['HEAD'] : ['--cached']
  const [patch, names, untracked] = await Promise.all([
    git(cwd, ['diff', ...DIFF_FLAGS, ...base], options),
    git(cwd, ['diff', '--name-only', ...DIFF_FLAGS, ...base], options),
    git(cwd, ['ls-files', '--others', '--exclude-standard'], options)
  ])
  return { files: lines(names), untracked: lines(untracked), patch }
}

async function branchDiff(
  cwd: string,
  baseRef: string,
  options: GitRuntimeOptions
): Promise<AiReviewDiff> {
  const compare = await getBranchCompare(cwd, baseRef, options)
  const mergeBase = compare.summary.mergeBase
  if (!mergeBase) {
    throw new AiReviewDiffError(
      compare.summary.errorMessage ?? `Could not compare this branch with ${baseRef}.`
    )
  }
  const [patch, names] = await Promise.all([
    git(cwd, ['diff', ...DIFF_FLAGS, mergeBase, 'HEAD'], options),
    git(cwd, ['diff', '--name-only', ...DIFF_FLAGS, mergeBase, 'HEAD'], options)
  ])
  return { files: lines(names), untracked: [], patch, scope: 'branch' }
}

export async function collectAiReviewDiff(
  cwd: string,
  range: AiReviewRange,
  options: GitRuntimeOptions
): Promise<AiReviewDiff> {
  const diff =
    range.kind === 'branch'
      ? await branchDiff(cwd, range.baseRef, options)
      : await uncommittedDiff(cwd, options)
  if (diff.files.length === 0 && diff.untracked.length === 0) {
    throw new AiReviewDiffError(
      range.kind === 'branch'
        ? `No changes on this branch compared with ${range.baseRef}.`
        : 'No uncommitted changes to review.'
    )
  }
  return diff
}
