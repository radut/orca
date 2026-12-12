// Real Git verifies the archive keeps the exact local-only commit and refuses stale evidence.
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, realpath, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { installRealWorkerThreadChildProcesses } from '../../../worker-thread-child-process/worker-thread-child-process-real.test-fixtures'
import { removeTree } from '../../../../shared/file-write/windows-transient-lock-removal'
import { listWorktreesStrict } from '../../../git/worktrees/catalog/worktree-listing'
import { areWorktreePathsEqual } from '../../../git/worktrees/catalog/worktree-path-comparison'
import { removeWorktree } from '../../../git/worktrees/removal/worktree-removal'
import { assertLocalBranchSafeToArchive } from './workspace-archive-checkout'

const execFileAsync = promisify(execFile)

installRealWorkerThreadChildProcesses()

let scratchDir = ''
let repoPath = ''
let worktreePath = ''

async function git(args: string[], cwd: string): Promise<string> {
  const { stdout } = await execFileAsync('git', args, { cwd })
  return stdout
}

beforeEach(async () => {
  // Canonicalize macOS /var temp paths to match Git's /private/var output.
  scratchDir = await realpath(await mkdtemp(join(tmpdir(), 'orca-archive-local-branch-')))
  repoPath = join(scratchDir, 'repo')
  worktreePath = join(scratchDir, 'workspaces', 'feature')
  await mkdir(repoPath, { recursive: true })
  await mkdir(join(scratchDir, 'workspaces'), { recursive: true })
  await git(['init', '-q'], repoPath)
  await git(['config', 'user.email', 'archive@example.invalid'], repoPath)
  await git(['config', 'user.name', 'Workspace Archive'], repoPath)
  await git(['config', 'core.autocrlf', 'false'], repoPath)
  await git(['config', 'maintenance.auto', 'false'], repoPath)
  await git(['config', 'gc.auto', '0'], repoPath)
  await writeFile(join(repoPath, 'seed.txt'), 'seed\n')
  await git(['add', '-A'], repoPath)
  await git(['commit', '-qm', 'seed'], repoPath)
  await git(['worktree', 'add', '-q', worktreePath, '-b', 'feature'], repoPath)
})

afterEach(async () => {
  await removeTree(scratchDir)
})

const repo = () => ({
  id: 'repo',
  path: repoPath,
  displayName: 'repo',
  badgeColor: 'blue',
  addedAt: 0
})

describe('archiving a checkout while keeping its local branch', () => {
  it('removes a clean checkout and restores the exact local-only commit from its kept branch', async () => {
    await git(['commit', '--allow-empty', '-qm', 'local experiment'], worktreePath)
    const ref = 'refs/heads/feature'
    const head = (await git(['rev-parse', 'HEAD'], worktreePath)).trim()
    await removeWorktree(repoPath, worktreePath, false, {
      deleteBranch: false,
      beforeCheckoutDelete: () =>
        assertLocalBranchSafeToArchive(repo(), worktreePath, {}, { ref, head })
    })

    expect(existsSync(worktreePath)).toBe(false)
    expect((await git(['rev-parse', ref], repoPath)).trim()).toBe(head)
    await git(['worktree', 'add', '-q', worktreePath, 'feature'], repoPath)
    expect((await git(['rev-parse', 'HEAD'], worktreePath)).trim()).toBe(head)
  })

  it('refuses to archive with stale branch evidence or private ignored files', async () => {
    const ref = 'refs/heads/feature'
    const oldHead = (await git(['rev-parse', 'HEAD'], worktreePath)).trim()
    await git(['commit', '--allow-empty', '-qm', 'new local work'], worktreePath)
    const head = (await git(['rev-parse', 'HEAD'], worktreePath)).trim()
    await expect(
      assertLocalBranchSafeToArchive(repo(), worktreePath, {}, { ref, head: oldHead })
    ).rejects.toThrow('local branch changed')
    await writeFile(join(repoPath, '.git', 'info', 'exclude'), 'local-settings.ini\n')
    await writeFile(join(worktreePath, 'local-settings.ini'), 'local value\n')
    await expect(
      assertLocalBranchSafeToArchive(repo(), worktreePath, {}, { ref, head })
    ).rejects.toThrow('ignored local files')
    expect(
      (await listWorktreesStrict(repoPath)).some((worktree) =>
        areWorktreePathsEqual(worktree.path, worktreePath)
      )
    ).toBe(true)
  })
})
