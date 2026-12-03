import { afterEach, expect, it } from 'vitest'
import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { copyLoginOver, saveLiveLogin } from './agent-login-live-file'

const roots: string[] = []
afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
})

function scratch(): { live: string; a: string; b: string; backups: string } {
  const root = mkdtempSync(join(tmpdir(), 'agent-login-'))
  roots.push(root)
  for (const dir of ['home', 'a', 'b']) {
    mkdirSync(join(root, dir))
  }
  return {
    live: join(root, 'home', 'login.json'),
    a: join(root, 'a', 'login.json'),
    b: join(root, 'b', 'login.json'),
    backups: join(root, 'backups')
  }
}

// A switch must keep the outgoing account's refreshed login and never let the agent's file point
// into another account's copy, or one account's tokens overwrite the other's.
it('switches by copying and keeps the refreshed login of the account left', async () => {
  const { live, a, b, backups } = scratch()
  writeFileSync(a, 'a-old')
  writeFileSync(b, 'b')
  writeFileSync(live, 'a-refreshed', { mode: 0o600 })

  await saveLiveLogin(live, a)
  await copyLoginOver(b, live, backups)
  writeFileSync(live, 'b-refreshed')

  expect(readFileSync(a, 'utf8')).toBe('a-refreshed')
  expect(readFileSync(b, 'utf8')).toBe('b')
  expect(lstatSync(live).isFile()).toBe(true)
  expect(readdirSync(backups).map((name) => readFileSync(join(backups, name), 'utf8'))).toEqual([
    'a-refreshed'
  ])
  if (process.platform !== 'win32') {
    expect(statSync(live).mode & 0o777).toBe(0o600)
  }
})

it.skipIf(process.platform === 'win32')(
  'replaces a link an older version left instead of writing through it',
  async () => {
    const { live, a, b, backups } = scratch()
    writeFileSync(a, 'a')
    writeFileSync(b, 'b')
    symlinkSync(a, live)

    await copyLoginOver(b, live, backups)

    expect(lstatSync(live).isSymbolicLink()).toBe(false)
    expect(readFileSync(live, 'utf8')).toBe('b')
    expect(readFileSync(a, 'utf8')).toBe('a')
  }
)
