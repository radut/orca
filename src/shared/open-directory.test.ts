import type * as Fs from 'node:fs'
import type * as FsPromises from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The Windows path must never reach opendir, which is what crashes there.
function refuseOnWindows(): void {
  if (process.platform === 'win32') {
    throw new Error('opendir called on Windows')
  }
}
vi.mock('node:fs', async (original) => {
  const fs = await original<typeof Fs>()
  return {
    ...fs,
    opendirSync: (...args: Parameters<typeof fs.opendirSync>) => {
      refuseOnWindows()
      return fs.opendirSync(...args)
    }
  }
})
const realFs = vi.hoisted((): { opendir?: typeof FsPromises.opendir } => ({}))
vi.mock('node:fs/promises', async (original) => {
  const fs = await original<typeof FsPromises>()
  realFs.opendir = fs.opendir
  return {
    ...fs,
    opendir: (...args: Parameters<typeof fs.opendir>) => {
      refuseOnWindows()
      return fs.opendir(...args)
    }
  }
})

import { openDirectory, openDirectorySync, type DirectoryHandle } from './open-directory'

const originalPlatform = process.platform
let root = ''

function setPlatform(platform: NodeJS.Platform): void {
  Object.defineProperty(process, 'platform', { configurable: true, value: platform })
}

async function listNames(directory: DirectoryHandle): Promise<string[]> {
  const names: string[] = []
  for await (const entry of directory) {
    names.push(`${entry.name}:${entry.isDirectory() ? 'dir' : 'file'}`)
  }
  return names.sort()
}

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'open-directory-'))
  await writeFile(path.join(root, 'Tool.CMD'), '')
  await mkdir(path.join(root, 'nested'))
})

afterEach(async () => {
  setPlatform(originalPlatform)
  await rm(root, { recursive: true, force: true })
})

describe('openDirectory on Windows', () => {
  it('lists what opendir lists and rejects missing or non-folder paths', async () => {
    const realOpendir = realFs.opendir
    if (!realOpendir) {
      throw new Error('node:fs/promises mock did not load')
    }
    const expected = await listNames(await realOpendir(root))
    setPlatform('win32')

    expect(await listNames(await openDirectory(root))).toEqual(expected)
    const sync = openDirectorySync(root)
    const syncNames: string[] = []
    for (let entry = sync.readSync(); entry; entry = sync.readSync()) {
      syncNames.push(`${entry.name}:${entry.isDirectory() ? 'dir' : 'file'}`)
    }
    expect(syncNames.sort()).toEqual(expected)

    await expect(openDirectory(path.join(root, 'missing'))).rejects.toMatchObject({
      code: 'ENOENT'
    })
    await expect(openDirectory(path.join(root, 'Tool.CMD'))).rejects.toMatchObject({
      code: 'ENOTDIR'
    })
    expect(() => openDirectorySync(path.join(root, 'missing'))).toThrow(
      expect.objectContaining({ code: 'ENOENT' })
    )
  })
})

const REPO_ROOT = path.resolve(import.meta.dirname, '../..')
const SCAN_ROOTS = ['src/main', 'src/shared']
// fs.cp walks folders with opendir; cpSync does only when given a filter (its default path is native).
const DIRECT_OPENDIR =
  /(?<![\w$])(opendir(Sync)?|cp)\s*\(|\{[^}]*\b(opendir(Sync)?|cp)\b[^}]*\}\s*from\s*'(node:)?fs|\.cp\(/
// The helper itself, plus script text that runs in child processes.
const ALLOWED = new Set([
  'src/shared/open-directory.ts',
  'src/shared/copy-path.ts',
  'src/main/managed-server/host-state/orcad-windows-host-state-ops.ts',
  'src/main/daemon/permissions/daemon-folder-access-probe.ts',
  'src/main/codex/history/shared-store/codex-thread-lock-probe-scripts.ts'
])

// Every DIRECT_OPENDIR match contains the word opendir, opendirSync or cp, so git grep narrows the scan to the few
// files that do instead of reading the whole tree, which timed out on loaded runners.
function candidateFiles(): string[] {
  const words = ['opendir', 'opendirSync', 'cp'].flatMap((word) => ['-e', word])
  const result = spawnSync('git', ['grep', '-lzwF', '--untracked', ...words, '--', ...SCAN_ROOTS], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024
  })
  // git grep exits 1 when nothing matches.
  if (result.status !== 0 && result.status !== 1) {
    throw new Error(`git grep failed: ${result.error?.message ?? result.stderr}`)
  }
  return result.stdout
    .split('\0')
    .filter(
      (file) => /\.(ts|tsx|mts|js|mjs)$/.test(file) && !/\.test\./.test(path.posix.basename(file))
    )
}

describe('direct opendir use', () => {
  it('goes through openDirectory or copyPath so Windows never opens a folder with opendir', () => {
    const offenders = candidateFiles()
      .filter((file) => !ALLOWED.has(file))
      .filter((file) => DIRECT_OPENDIR.test(readFileSync(path.join(REPO_ROOT, file), 'utf8')))
    expect(offenders).toEqual([])
  })
})
