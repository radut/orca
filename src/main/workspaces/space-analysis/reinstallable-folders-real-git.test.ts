import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, realpathSync } from 'node:fs'
import { link, mkdir, rm, symlink, truncate, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CACHEDIR_TAG_SIGNATURE } from '#shared/workspace-disk-space/reinstallable-folders'
import { findReinstallableFolders, freeReinstallableFolders } from './reinstallable-folders'

const BIG = 60 * 1024 * 1024

function git(args: string[], cwd: string): void {
  execFileSync('git', args, { cwd, stdio: 'pipe' })
}

describe('reinstallable folders (real git)', () => {
  let scratch = ''
  let worktreePath = ''
  let outsidePath = ''

  async function bigFile(relativePath: string, root = worktreePath): Promise<void> {
    const path = join(root, relativePath)
    await mkdir(join(path, '..'), { recursive: true })
    await writeFile(path, '')
    // Sparse: the logical size counts without using the test machine's disk.
    await truncate(path, BIG)
  }

  beforeEach(async () => {
    scratch = realpathSync(mkdtempSync(join(tmpdir(), 'orca-reinstallable-')))
    worktreePath = join(scratch, 'repo')
    outsidePath = join(scratch, 'outside')
    await mkdir(join(worktreePath, 'tracked-cache'), { recursive: true })
    for (const name of ['app', 'small', 'hardlinked']) {
      await mkdir(join(worktreePath, 'packages', name), { recursive: true })
      await writeFile(join(worktreePath, 'packages', name, 'package.json'), '{}')
    }
    git(['init', '-q'], worktreePath)
    await writeFile(
      join(worktreePath, '.gitignore'),
      'node_modules/\n.cache/\nfake-cache/\nlinked/\nlinked-cache\n'
    )
    await writeFile(join(worktreePath, 'tracked-cache', 'CACHEDIR.TAG'), CACHEDIR_TAG_SIGNATURE)
    git(['add', '.'], worktreePath)
    git(
      ['-c', 'user.email=t@example.com', '-c', 'user.name=T', 'commit', '-qm', 'init'],
      worktreePath
    )

    await bigFile('node_modules/pkg/index.js')
    await bigFile('packages/app/node_modules/dep/big.bin')
    await bigFile('.cache/tool/blob')
    await writeFile(join(worktreePath, '.cache/CACHEDIR.TAG'), `${CACHEDIR_TAG_SIGNATURE}\n`)
    await bigFile('fake-cache/blob')
    await writeFile(join(worktreePath, 'fake-cache/CACHEDIR.TAG'), 'Signature: not-a-cache')
    await bigFile('tracked-cache/blob')
    await bigFile('untracked-cache/blob')
    await writeFile(join(worktreePath, 'untracked-cache/CACHEDIR.TAG'), CACHEDIR_TAG_SIGNATURE)
    await mkdir(join(worktreePath, 'packages/small/node_modules'), { recursive: true })
    await writeFile(join(worktreePath, 'packages/small/node_modules/a.js'), 'x')
    // Hard links free nothing, as in a pnpm install.
    await bigFile('store/big.bin', scratch)
    await mkdir(join(worktreePath, 'packages/hardlinked/node_modules'), { recursive: true })
    await link(
      join(scratch, 'store/big.bin'),
      join(worktreePath, 'packages/hardlinked/node_modules/big.bin')
    )
    // Links out of the worktree are never followed or deleted through.
    await bigFile('node_modules/dep/big.bin', outsidePath)
    await writeFile(join(outsidePath, 'CACHEDIR.TAG'), CACHEDIR_TAG_SIGNATURE)
    const type = process.platform === 'win32' ? 'junction' : 'dir'
    await mkdir(join(worktreePath, 'linked'))
    await symlink(
      join(outsidePath, 'node_modules'),
      join(worktreePath, 'linked/node_modules'),
      type
    )
    await symlink(outsidePath, join(worktreePath, 'linked-cache'), type)
  })

  afterEach(async () => {
    await rm(scratch, { recursive: true, force: true })
  })

  it('selects only ignored node_modules and tagged cache directories inside the worktree', async () => {
    const scan = await findReinstallableFolders({ worktreePath })
    expect(scan.folders.map(({ relativePath, kind }) => [relativePath, kind]).sort()).toEqual([
      ['.cache/', 'cache-dir'],
      ['node_modules/', 'node-modules'],
      ['packages/app/node_modules/', 'node-modules']
    ])
    expect(scan.folders.every((folder) => folder.sizeBytes >= BIG)).toBe(true)
    expect(scan.skippedSmallCount).toBe(2)
  })

  it('deletes only selected folders, never tracked, non-ignored or linked targets', async () => {
    const result = await freeReinstallableFolders({
      worktreePath,
      relativePaths: [
        'node_modules/',
        '.cache/',
        'tracked-cache/',
        'untracked-cache/',
        'linked/node_modules/',
        'linked-cache/',
        '../outside/',
        'packages/hardlinked/node_modules/'
      ]
    })
    expect(result.deletedPaths.sort()).toEqual(['.cache/', 'node_modules/'])
    expect(result.freedBytes).toBeGreaterThanOrEqual(2 * BIG)
    expect(existsSync(join(worktreePath, 'node_modules'))).toBe(false)
    expect(existsSync(join(worktreePath, 'packages/app/node_modules/dep/big.bin'))).toBe(true)
    expect(existsSync(join(worktreePath, 'tracked-cache/blob'))).toBe(true)
    expect(existsSync(join(worktreePath, 'untracked-cache/blob'))).toBe(true)
    expect(existsSync(join(worktreePath, 'packages/hardlinked/node_modules/big.bin'))).toBe(true)
    expect(existsSync(join(outsidePath, 'node_modules/dep/big.bin'))).toBe(true)
    expect(existsSync(join(outsidePath, 'CACHEDIR.TAG'))).toBe(true)
  })
})
