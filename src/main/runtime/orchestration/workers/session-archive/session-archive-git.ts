import { rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { gitExecFileAsync } from '../../../../git/command-runner/git-exec-file'
import { SESSION_ARCHIVE_BUNDLE_FILE } from './session-archive-manifest'

// Untracked files that look like credentials stay on the host, as a cloud handoff leaves them.
const SECRET_PATHSPECS = [
  ':(exclude,glob)**/.env',
  ':(exclude,glob)**/.env.*',
  ':(exclude,glob)**/*.pem',
  ':(exclude,glob)**/*.key',
  ':(exclude,glob)**/*.p12',
  ':(exclude,glob)**/*.tfvars'
]
const MAX_UNTRACKED_FILE_BYTES = 20 * 1024 * 1024
const MAX_BUNDLE_BYTES = 500 * 1024 * 1024
// Git has no identity in a fresh pod; the snapshot commit never leaves the archive under it.
const SNAPSHOT_IDENTITY = {
  GIT_AUTHOR_NAME: 'Orca',
  GIT_AUTHOR_EMAIL: 'orca@localhost',
  GIT_COMMITTER_NAME: 'Orca',
  GIT_COMMITTER_EMAIL: 'orca@localhost'
}

export type PackedRepo = {
  branch: string | null
  head: string
  base: { ref: string | null; sha: string | null }
  snapshot: string | null
  remoteUrl: string | null
  bundled: boolean
  excluded: string[]
}

async function git(cwd: string, args: string[], env?: NodeJS.ProcessEnv): Promise<string> {
  const { stdout } = await gitExecFileAsync(args, { cwd, ...(env ? { env } : {}) })
  return String(stdout).trim()
}

async function gitOrNull(cwd: string, args: string[]): Promise<string | null> {
  try {
    const out = await git(cwd, args)
    return out === '' ? null : out
  } catch {
    return null
  }
}

/**
 * Packs the worktree into `<staging>/repo.bundle`: the commits since `base` plus a snapshot commit of
 * the uncommitted and untracked files. HEAD, the index and the working tree are left as they were.
 */
export async function packWorktreeRepo(
  cwd: string,
  staging: string,
  baseRef: string | null
): Promise<PackedRepo> {
  const head = await git(cwd, ['rev-parse', 'HEAD'])
  const branch = await gitOrNull(cwd, ['symbolic-ref', '--short', '-q', 'HEAD'])
  const remoteUrl = await gitOrNull(cwd, ['remote', 'get-url', 'origin'])
  const baseSha = baseRef ? await gitOrNull(cwd, ['merge-base', head, baseRef]) : null
  const { snapshot, excluded } = await snapshotWorkingTree(cwd, staging, head)
  const tag = `refs/orca/session-archive/${process.pid}-${Date.now()}`
  const refs = [`${tag}/head`, ...(snapshot ? [`${tag}/snapshot`] : [])]
  const bundled = snapshot !== null || baseSha !== head
  if (bundled) {
    await git(cwd, ['update-ref', `${tag}/head`, head])
    if (snapshot) {
      await git(cwd, ['update-ref', `${tag}/snapshot`, snapshot])
    }
    try {
      const bundlePath = join(staging, SESSION_ARCHIVE_BUNDLE_FILE)
      await git(cwd, ['bundle', 'create', bundlePath, ...refs, ...(baseSha ? [`^${baseSha}`] : [])])
      if ((await stat(bundlePath)).size > MAX_BUNDLE_BYTES) {
        throw new Error('The worktree bundle is larger than the session archive allows.')
      }
    } finally {
      for (const ref of refs) {
        await gitOrNull(cwd, ['update-ref', '-d', ref])
      }
    }
  }
  return {
    branch,
    head,
    base: { ref: baseRef, sha: baseSha },
    snapshot,
    remoteUrl,
    bundled,
    excluded
  }
}

/** A commit of HEAD plus every change, built in a private index so the worktree's own is untouched. */
async function snapshotWorkingTree(
  cwd: string,
  staging: string,
  head: string
): Promise<{ snapshot: string | null; excluded: string[] }> {
  const env = { ...process.env, GIT_INDEX_FILE: join(staging, '.snapshot-index') }
  try {
    await git(cwd, ['read-tree', head], env)
    const excluded = await largeUntrackedFiles(cwd)
    const skip = excluded.map((path) => `:(exclude,literal)${path}`)
    await git(cwd, ['add', '-A', '--', '.', ...SECRET_PATHSPECS, ...skip], env)
    const secrets = await gitOrNull(cwd, [
      'ls-files',
      '--others',
      '--exclude-standard',
      '--',
      ...SECRET_PATHSPECS.map((spec) => spec.replace(':(exclude,glob)', ':(glob)'))
    ])
    const tree = await git(cwd, ['write-tree'], env)
    const headTree = await git(cwd, ['rev-parse', `${head}^{tree}`])
    const allExcluded = [...excluded, ...(secrets ? secrets.split('\n') : [])]
    if (tree === headTree) {
      return { snapshot: null, excluded: allExcluded }
    }
    const snapshot = await git(
      cwd,
      ['commit-tree', tree, '-p', head, '-m', 'Orca session snapshot'],
      { ...env, ...SNAPSHOT_IDENTITY }
    )
    return { snapshot, excluded: allExcluded }
  } finally {
    await rm(env.GIT_INDEX_FILE, { force: true })
  }
}

async function largeUntrackedFiles(cwd: string): Promise<string[]> {
  const listed = await gitOrNull(cwd, ['ls-files', '--others', '--exclude-standard', '-z'])
  const paths = listed ? listed.split('\0').filter(Boolean) : []
  const large: string[] = []
  for (const path of paths) {
    const size = await stat(join(cwd, path)).then(
      (info) => info.size,
      () => 0
    )
    if (size > MAX_UNTRACKED_FILE_BYTES) {
      large.push(path)
    }
  }
  return large
}

/**
 * Lays a packed repo onto a worktree already checked out at the repo's base: fetches the bundle,
 * moves the branch to `head`, then puts the snapshot's changes back as uncommitted work.
 */
export async function restoreWorktreeRepo(
  cwd: string,
  turnDir: string,
  repo: PackedRepo
): Promise<void> {
  if (repo.base.sha && !(await gitOrNull(cwd, ['cat-file', '-e', `${repo.base.sha}^{commit}`]))) {
    // The base lives on the remote; a host that never fetched it cannot apply the bundle.
    await git(cwd, ['fetch', '--quiet', 'origin'])
  }
  if (repo.bundled) {
    const bundle = join(turnDir, SESSION_ARCHIVE_BUNDLE_FILE)
    await git(cwd, ['bundle', 'verify', bundle])
    await git(cwd, ['fetch', '--quiet', '--no-tags', bundle, '+refs/orca/*:refs/orca-restore/*'])
  }
  // The manifest admits only full object ids here; `--end-of-options` keeps them revisions anyway.
  await git(cwd, ['reset', '--hard', '-q', '--end-of-options', repo.head])
  if (repo.snapshot) {
    // Two-tree read-tree moves the working tree to the snapshot; the mixed reset keeps it as changes.
    await git(cwd, ['read-tree', '-u', '-m', '--end-of-options', repo.head, repo.snapshot])
    await git(cwd, ['reset', '-q'])
  }
  await gitOrNull(cwd, ['for-each-ref', '--format=delete %(refname)', 'refs/orca-restore/']).then(
    (lines) =>
      lines ? gitExecFileAsync(['update-ref', '--stdin'], { cwd, stdin: `${lines}\n` }) : undefined
  )
}
