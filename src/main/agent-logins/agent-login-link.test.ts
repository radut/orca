import { afterEach, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { agentLoginLinkState, pointAgentLoginAt, reconcileAgentLogin } from './agent-login-link'

const roots: string[] = []
afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
})

// An agent saves a refreshed login by renaming a temp file over the link; losing that file loses
// the only valid refresh token, so the relink must keep it in the selected login's copy.
it.skipIf(process.platform === 'win32')('keeps a login the agent saved over the link', async () => {
  const root = mkdtempSync(join(tmpdir(), 'agent-login-'))
  roots.push(root)
  const path = join(root, 'home', 'login.json')
  const copy = join(root, 'logins', 'a', 'login.json')
  mkdirSync(join(root, 'home'), { recursive: true })
  mkdirSync(join(root, 'logins', 'a'), { recursive: true })
  writeFileSync(copy, 'first')
  await pointAgentLoginAt(path, copy)
  writeFileSync(join(root, 'home', 'temp'), 'refreshed')
  renameSync(join(root, 'home', 'temp'), path)

  expect(await agentLoginLinkState(path, copy)).toBe('detached')
  expect(await reconcileAgentLogin(path, copy)).toBe('linked')
  expect(readFileSync(copy, 'utf8')).toBe('refreshed')
  expect(await agentLoginLinkState(path, copy)).toBe('linked')
})
