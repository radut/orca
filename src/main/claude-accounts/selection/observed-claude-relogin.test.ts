import { mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { ClaudeManagedAccount } from '../../../shared/agent-accounts/managed-account-types'
import {
  applyObservedClaudeRelogins,
  readClaudeFolderCredentialsState
} from './observed-claude-relogin'

const SIGNED_OUT_AT = 1_800_000_000_000
const login = { email: 'a@example.invalid', organizationUuid: 'org-a', organizationName: null }
const dirs: string[] = []

afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

async function observe(
  refreshToken: string,
  writtenAt: number,
  folderLogin = login
): Promise<ClaudeManagedAccount> {
  const home = mkdtempSync(join(tmpdir(), 'orca-claude-relogin-'))
  dirs.push(home)
  const file = join(home, '.credentials.json')
  writeFileSync(file, JSON.stringify({ claudeAiOauth: { accessToken: 'fake', refreshToken } }))
  utimesSync(file, writtenAt / 1000, writtenAt / 1000)
  const account: ClaudeManagedAccount = {
    id: 'a',
    ...login,
    managedAuthPath: home,
    authMethod: 'subscription-oauth',
    createdAt: 1,
    updatedAt: 1,
    lastAuthenticatedAt: SIGNED_OUT_AT - 60_000,
    signedOutAt: SIGNED_OUT_AT
  }
  const credentials = await readClaudeFolderCredentialsState(home)
  const next = applyObservedClaudeRelogins(
    [account],
    new Map(credentials ? [['a', { login: folderLogin, ...credentials }]] : [])
  )
  return next?.accounts[0] ?? account
}

describe('a login written into a signed-out account folder', () => {
  it('signs the account in again only when it is renewable, newer and the same account', async () => {
    const relogged = await observe('fake-refresh', SIGNED_OUT_AT + 5_000)
    expect(relogged.signedOutAt).toBeUndefined()
    expect(relogged.lastAuthenticatedAt).toBe(SIGNED_OUT_AT + 5_000)

    // Claude records an ended login with an empty refresh token.
    expect((await observe('', SIGNED_OUT_AT + 5_000)).signedOutAt).toBe(SIGNED_OUT_AT)
    expect((await observe('fake-refresh', SIGNED_OUT_AT - 5_000)).signedOutAt).toBe(SIGNED_OUT_AT)
    const other = { ...login, email: 'b@example.invalid' }
    expect((await observe('fake-refresh', SIGNED_OUT_AT + 5_000, other)).signedOutAt).toBe(
      SIGNED_OUT_AT
    )
  })
})
