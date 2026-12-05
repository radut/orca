import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { applySpaceReclaimPlan } from './space-reclaim-apply'
import type { SpaceReclaimPlan, SpaceReclaimRemoval } from './space-reclaim-plan'

const temps: string[] = []

function git(cwd: string, ...args: string[]): void {
  execFileSync('git', args, { cwd, stdio: 'ignore' })
}

/** A clone of a bare origin with one pushed commit and a linked worktree on a pushed branch. */
function setup(): { repo: string; worktree: string } {
  const root = mkdtempSync(join(tmpdir(), 'space-reclaim-'))
  temps.push(root)
  const origin = join(root, 'origin.git')
  const repo = join(root, 'repo')
  git(root, 'init', '--bare', '-q', origin)
  git(root, 'clone', '-q', origin, repo)
  git(repo, 'config', 'user.email', 'test@example.com')
  git(repo, 'config', 'user.name', 'Test')
  git(repo, 'config', 'commit.gpgsign', 'false')
  writeFileSync(join(repo, 'a.txt'), 'a')
  git(repo, 'add', '.')
  git(repo, 'commit', '-q', '-m', 'init')
  git(repo, 'push', '-q', 'origin', 'HEAD:refs/heads/main')
  const worktree = join(root, 'wt')
  git(repo, 'worktree', 'add', '-q', '-b', 'topic', worktree)
  git(worktree, 'push', '-q', 'origin', 'topic')
  return { repo, worktree }
}

function plan(removal: SpaceReclaimRemoval): SpaceReclaimPlan {
  return {
    candidate: {
      id: 'x',
      group: 'unmanaged-worktree',
      reason: 'not-managed-clean-pushed',
      action: 'remove-unmanaged',
      path: 'x',
      displayName: 'x',
      sizeBytes: 1,
      idleDays: 9
    },
    removal
  }
}

afterEach(() => {
  for (const path of temps.splice(0)) {
    rmSync(path, { recursive: true, force: true })
  }
})

describe('applySpaceReclaimPlan', () => {
  it('refuses a worktree that gained uncommitted changes after the scan', async () => {
    const { repo, worktree } = setup()
    writeFileSync(join(worktree, 'new.txt'), 'work in progress')
    const result = await applySpaceReclaimPlan(
      plan({ kind: 'git-worktree', worktreePath: worktree, gitCwd: repo })
    )
    expect(result).toMatchObject({ ok: false, reason: 'has-work' })
    expect(existsSync(join(worktree, 'new.txt'))).toBe(true)
  })

  it('refuses a worktree with commits no remote has', async () => {
    const { worktree } = setup()
    writeFileSync(join(worktree, 'b.txt'), 'b')
    git(worktree, 'add', '.')
    git(
      worktree,
      '-c',
      'user.email=t@example.com',
      '-c',
      'user.name=T',
      'commit',
      '-q',
      '-m',
      'local'
    )
    const result = await applySpaceReclaimPlan(
      plan({ kind: 'git-worktree', worktreePath: worktree, gitCwd: worktree })
    )
    expect(result).toMatchObject({ ok: false, reason: 'has-work' })
    expect(existsSync(worktree)).toBe(true)
  })

  it('refuses a clone whose other branch or stash holds unpushed work', async () => {
    const { repo } = setup()
    git(repo, 'checkout', '-q', '-b', 'side')
    writeFileSync(join(repo, 'c.txt'), 'c')
    git(repo, 'add', '.')
    git(repo, 'commit', '-q', '-m', 'side work')
    git(repo, 'checkout', '-q', '-')
    expect(await applySpaceReclaimPlan(plan({ kind: 'clone', path: repo }))).toMatchObject({
      ok: false,
      reason: 'has-work'
    })
    expect(existsSync(join(repo, '.git'))).toBe(true)
  })

  it('removes a clean, pushed worktree and keeps its branch', async () => {
    const { repo, worktree } = setup()
    const result = await applySpaceReclaimPlan(
      plan({ kind: 'git-worktree', worktreePath: worktree, gitCwd: worktree })
    )
    expect(result).toEqual({ ok: true, freedBytes: 1 })
    expect(existsSync(worktree)).toBe(false)
    execFileSync('git', ['rev-parse', '--verify', 'refs/heads/topic'], { cwd: repo })
  })
})
