import { randomUUID } from 'node:crypto'
import { mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SESSION_ARCHIVE_BUNDLE_FILE } from './session-archive-manifest'
import { captureWorktree, deleteRefs, git, gitOrNull, type PackedRepo } from './session-archive-git'

const MAX_BUNDLE_BYTES = 500 * 1024 * 1024
// Object sizes on disk only estimate a bundle's; this close to the cap the real bundle decides.
const SIZE_ESTIMATE_MARGIN = 0.8
const BUNDLE_TOO_LARGE = 'The worktree bundle is larger than the session archive allows.'

/**
 * The commits a bundle leaves out. A move passes the ones its target confirmed it holds (none: the
 * bundle is whole). With `null` nothing was confirmed: the capture's base when it has one, else
 * whatever a remote branch here holds.
 */
export type BundleBasis = readonly string[] | null

function packRevs(repo: PackedRepo, heads: string[], basis: BundleBasis): string[] {
  if (basis !== null) {
    return [...heads, ...basis.map((sha) => `^${sha}`)]
  }
  return [...heads, ...(repo.base.sha ? [`^${repo.base.sha}`] : ['--not', '--remotes'])]
}

function capturedCommits(repo: PackedRepo): string[] {
  return [repo.head, ...(repo.snapshot ? [repo.snapshot] : [])]
}

/**
 * Writes `<staging>/repo.bundle` for a capture: its commits less `basis`, plus its snapshot.
 * Returns the capture with `bundled` settled; none is written when the basis holds them all.
 */
export async function bundleCapture(
  cwd: string,
  staging: string,
  repo: PackedRepo,
  basis: BundleBasis
): Promise<PackedRepo> {
  if (
    (await gitOrNull(cwd, ['rev-list', '-1', ...packRevs(repo, capturedCommits(repo), basis)])) ===
    null
  ) {
    return { ...repo, bundled: false }
  }
  const namespace = `refs/orca/session-archive/${randomUUID()}`
  const refs = [`${namespace}/head`, ...(repo.snapshot ? [`${namespace}/snapshot`] : [])]
  try {
    await git(cwd, ['update-ref', `${namespace}/head`, repo.head])
    if (repo.snapshot) {
      await git(cwd, ['update-ref', `${namespace}/snapshot`, repo.snapshot])
    }
    const bundlePath = join(staging, SESSION_ARCHIVE_BUNDLE_FILE)
    await git(cwd, ['bundle', 'create', bundlePath, ...packRevs(repo, refs, basis)])
    if ((await stat(bundlePath)).size > MAX_BUNDLE_BYTES) {
      throw new Error(BUNDLE_TOO_LARGE)
    }
    return { ...repo, bundled: true }
  } finally {
    await deleteRefs(cwd, namespace)
  }
}

/** Sizes the worktree's archive before anything stops: why it cannot be packed, or null. */
export async function whyWorktreeCannotBundle(
  cwd: string,
  baseRef: string | null,
  basis: BundleBasis
): Promise<string | null> {
  const staging = await mkdtemp(join(tmpdir(), 'orca-archive-check-'))
  try {
    const repo = await captureWorktree(cwd, staging, baseRef)
    const revs = packRevs(repo, capturedCommits(repo), basis)
    // Git before 2.31 has no --disk-usage; the real bundle sizes it then.
    const usage = await gitOrNull(cwd, ['rev-list', '--objects', '--disk-usage', ...revs])
    const bytes = usage === null ? Number.NaN : Number(usage)
    if (bytes > MAX_BUNDLE_BYTES) {
      return BUNDLE_TOO_LARGE
    }
    if (!(bytes <= MAX_BUNDLE_BYTES * SIZE_ESTIMATE_MARGIN)) {
      await bundleCapture(cwd, staging, repo, basis)
    }
    return null
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  } finally {
    await rm(staging, { recursive: true, force: true })
  }
}
