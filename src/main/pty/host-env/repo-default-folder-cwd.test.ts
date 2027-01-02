import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { resolveContainedDefaultFolder } from './repo-default-folder-cwd'

let base: string | undefined
afterEach(() => base && rmSync(base, { recursive: true, force: true }))

it('starts only in a default folder that stays inside the worktree', async () => {
  base = mkdtempSync(path.join(tmpdir(), 'orca-default-folder-'))
  const root = path.join(base, 'checkout')
  const outside = path.join(base, 'outside')
  mkdirSync(path.join(root, 'apps', 'web'), { recursive: true })
  mkdirSync(outside)
  symlinkSync(outside, path.join(root, 'escape'), process.platform === 'win32' ? 'junction' : 'dir')

  expect(await resolveContainedDefaultFolder(root, 'apps/web/')).toBe(
    path.join(root, 'apps', 'web')
  )
  expect(await resolveContainedDefaultFolder(root, '../outside')).toBeNull()
  expect(await resolveContainedDefaultFolder(root, 'apps/../../outside')).toBeNull()
  expect(await resolveContainedDefaultFolder(root, outside)).toBeNull()
  expect(await resolveContainedDefaultFolder(root, 'escape')).toBeNull()
  expect(await resolveContainedDefaultFolder(root, 'apps/missing')).toBeNull()
})
