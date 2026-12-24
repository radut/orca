import { execFileSync } from 'node:child_process'
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  stat,
  utimes,
  writeFile
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  applyBringChangesIn,
  previewBringChangesIn,
  undoBringChangesIn
} from './bring-changes-in-apply'

let root = ''
let main = ''
let task = ''

const git = (cwd: string, args: string[]): string =>
  execFileSync('git', ['-c', 'commit.gpgSign=false', ...args], {
    cwd,
    stdio: 'pipe',
    encoding: 'utf8'
  }).trim()

async function commitFile(cwd: string, name: string, content: string | Buffer): Promise<void> {
  await mkdir(join(cwd, name, '..'), { recursive: true })
  await writeFile(join(cwd, name), content)
  git(cwd, ['add', name])
  git(cwd, ['commit', '-qm', name])
}

/** Everything a user could lose: HEAD, the branch, index and every file's bytes. */
function checkoutState(cwd: string): string {
  return [
    git(cwd, ['rev-parse', 'HEAD']),
    git(cwd, ['status', '--porcelain=v1', '--untracked-files=all', '--ignored']),
    git(cwd, ['ls-files', '--stage']),
    git(cwd, ['diff']),
    git(cwd, ['diff', '--cached'])
  ].join('\n--\n')
}

async function previewRequest(mode: 'staged' | 'merge') {
  const preview = await previewBringChangesIn(task, {})
  expect(preview.status).toBe('ready')
  return {
    mode,
    expectedMainHead: preview.mainHead!,
    expectedResultTree: preview.resultTree!
  }
}

beforeEach(async () => {
  vi.stubEnv('GIT_CONFIG_NOSYSTEM', '1')
  root = await realpath(await mkdtemp(join(tmpdir(), 'orca-bring-changes-')))
  vi.stubEnv('GIT_CONFIG_GLOBAL', join(root, 'no-global-gitconfig'))
  main = join(root, 'main')
  task = join(root, 'task')
  git(root, ['init', '-q', '-b', 'main', 'main'])
  git(main, ['config', 'user.name', 'Orca Test'])
  git(main, ['config', 'user.email', 'orca@example.invalid'])
  git(main, ['config', 'core.autocrlf', 'false'])
  await commitFile(main, '.gitignore', '.env\n')
  await commitFile(main, 'shared.txt', 'one\ntwo\n')
  await commitFile(main, 'old-name.txt', 'renamed content\n')
  await commitFile(main, 'gone.txt', 'delete me\n')
  await commitFile(main, 'locked/keep.txt', 'keep\n')
  git(main, ['worktree', 'add', '-q', '-b', 'task', task])
})

afterEach(async () => {
  vi.unstubAllEnvs()
  await chmod(join(main, 'locked'), 0o755).catch(() => undefined)
  await rm(root, { recursive: true, force: true })
})

describe('bring changes in, against real git', () => {
  it('stages committed and uncommitted task work in a main checkout that moved on, and Undo restores it exactly', async () => {
    await commitFile(task, 'shared.txt', 'one\ntwo\nthree from task\n')
    git(task, ['mv', 'old-name.txt', 'new-name.txt'])
    git(task, ['rm', '-q', 'gone.txt'])
    git(task, ['commit', '-qm', 'task work'])
    await writeFile(join(task, 'tool.sh'), '#!/bin/sh\n')
    await chmod(join(task, 'tool.sh'), 0o755)
    await writeFile(join(task, 'image.bin'), Buffer.from([0, 1, 2, 255, 0]))
    await writeFile(join(task, '.env'), 'SECRET=1\n')
    // The main checkout moved on and holds an unrelated edit of its own.
    await commitFile(main, 'main-only.txt', 'from main\n')
    await writeFile(join(main, 'locked/keep.txt'), 'my own edit\n')
    const taskBefore = checkoutState(task)
    const mainBefore = checkoutState(main)
    // Same bytes, newer stat: the index still records the old one.
    await utimes(join(main, 'shared.txt'), 2_000_000_000, 2_000_000_060)

    const result = await applyBringChangesIn(task, await previewRequest('staged'), 'me', {})

    expect(result).toMatchObject({ status: 'applied', mode: 'staged' })
    expect(git(main, ['diff', '--cached', '--name-status', '-M'])).toBe(
      [
        'D\tgone.txt',
        'A\timage.bin',
        'R100\told-name.txt\tnew-name.txt',
        'M\tshared.txt',
        'A\ttool.sh'
      ].join('\n')
    )
    expect(await readFile(join(main, 'shared.txt'), 'utf8')).toBe('one\ntwo\nthree from task\n')
    expect([...(await readFile(join(main, 'image.bin')))]).toEqual([0, 1, 2, 255, 0])
    if (process.platform !== 'win32') {
      expect((await stat(join(main, 'tool.sh'))).mode & 0o111).not.toBe(0)
    }
    await expect(stat(join(main, '.env'))).rejects.toThrow()
    expect(await readFile(join(main, 'locked/keep.txt'), 'utf8')).toBe('my own edit\n')
    expect(checkoutState(task)).toBe(taskBefore)

    if (result.status !== 'applied' || !result.undoId) {
      throw new Error('expected an Undo')
    }
    const undo = await undoBringChangesIn(result.undoId, 'me', {})
    expect(undo).toEqual({ status: 'undone' })
    expect(checkoutState(main)).toBe(mainBefore)
  })

  it('stops before writing when the main checkout has its own changes in the same file, or the result conflicts', async () => {
    await commitFile(task, 'shared.txt', 'one\nTWO\n')
    await writeFile(join(main, 'shared.txt'), 'one\ntwo\nlocal\n')
    const mainBefore = checkoutState(main)
    const preview = await previewBringChangesIn(task, {})
    expect(preview.blockers).toEqual([{ kind: 'main-files-in-the-way', paths: ['shared.txt'] }])

    git(main, ['checkout', '--', 'shared.txt'])
    await commitFile(main, 'shared.txt', 'one\ndeux\n')
    const conflicted = checkoutState(main)
    expect((await previewBringChangesIn(task, {})).blockers).toEqual([
      { kind: 'conflicts', paths: ['shared.txt'] }
    ])
    expect(checkoutState(main)).toBe(conflicted)
    expect(mainBefore).not.toBe(conflicted)
  })

  it('never overwrites ignored files in the main checkout, even where a folder must go', async () => {
    await commitFile(task, '.gitignore', '.env\nbuild\nout.log\n')
    git(task, ['add', '-f', '--', '.gitignore'])
    await mkdir(join(task, 'build'), { recursive: true })
    await writeFile(join(task, 'build/x.txt'), 'tracked by the task\n')
    await writeFile(join(task, 'out.log'), 'tracked by the task\n')
    git(task, ['add', '-f', '--', 'build/x.txt', 'out.log'])
    git(task, ['commit', '-qm', 'task tracks paths main ignores'])
    await writeFile(join(main, '.git/info/exclude'), 'build\nout.log\n')
    await writeFile(join(main, 'build'), 'my ignored build output\n')
    await writeFile(join(main, 'out.log'), 'my ignored log\n')
    const mainBefore = checkoutState(main)

    const preview = await previewBringChangesIn(task, {})

    expect(preview.blockers).toEqual([
      { kind: 'main-files-in-the-way', paths: ['build/x.txt', 'out.log'] }
    ])
    expect(await readFile(join(main, 'build'), 'utf8')).toBe('my ignored build output\n')
    expect(await readFile(join(main, 'out.log'), 'utf8')).toBe('my ignored log\n')
    expect(checkoutState(main)).toBe(mainBefore)
  })

  it('leaves the main checkout exactly as it was when the branch cannot move after the files did', async () => {
    await commitFile(task, 'shared.txt', 'one\ntwo\nthree\n')
    await commitFile(main, 'main-only.txt', 'from main\n')
    const request = await previewRequest('merge')
    const mainBefore = checkoutState(main)
    await writeFile(join(main, '.git/refs/heads/main.lock'), '')

    const result = await applyBringChangesIn(task, request, 'me', {})

    expect(result).toMatchObject({ status: 'failed', restored: true })
    expect(checkoutState(main)).toBe(mainBefore)
  })

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
    'puts every file back when writing the files fails half way',
    async () => {
      await commitFile(task, 'shared.txt', 'one\ntwo\nthree\n')
      await commitFile(task, 'locked/new.txt', 'cannot land\n')
      await commitFile(task, 'zz/new.txt', 'lands after the failure\n')
      const request = await previewRequest('staged')
      const mainBefore = checkoutState(main)
      await chmod(join(main, 'locked'), 0o555)

      const result = await applyBringChangesIn(task, request, 'me', {})

      expect(result).toMatchObject({ status: 'failed', restored: true })
      expect(checkoutState(main)).toBe(mainBefore)
      await expect(stat(join(main, 'zz'))).rejects.toThrow()
    }
  )
})
