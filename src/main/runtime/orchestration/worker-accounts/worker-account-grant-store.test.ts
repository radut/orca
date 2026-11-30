import { mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { putWorkerAccountGrant, workerAccountGrantLaunchEnv } from './worker-account-grant-store'

const roots: string[] = []
afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
})

function userData(): string {
  const root = mkdtempSync(join(tmpdir(), 'grant-store-'))
  roots.push(root)
  return root
}

it('launches only the account a grant names, from private files outside the worktree', async () => {
  const data = userData()
  const token = 'test-setup-token-0123456789abcdef'
  await putWorkerAccountGrant(data, {
    grantId: 'grant-0001',
    agent: 'claude',
    accountId: 'acct-a',
    credential: { kind: 'claude-setup-token', token }
  })
  const env = await workerAccountGrantLaunchEnv(data, {
    grantId: 'grant-0001',
    agent: 'claude',
    accountId: 'acct-a'
  })
  expect(env).toEqual({
    ORCA_LAUNCH_CLAUDE_CONFIG_DIR: join(data, 'worker-account-grants', 'claude-home'),
    CLAUDE_CODE_OAUTH_TOKEN: token
  })
  if (process.platform !== 'win32') {
    const file = join(data, 'worker-account-grants', 'grants', 'grant-0001.json')
    expect(statSync(file).mode & 0o077).toBe(0)
  }
  // A start naming another account, or another agent, never runs on this login.
  await expect(
    workerAccountGrantLaunchEnv(data, {
      grantId: 'grant-0001',
      agent: 'claude',
      accountId: 'acct-b'
    })
  ).rejects.toThrow(/not on this computer/)
  await expect(
    workerAccountGrantLaunchEnv(data, {
      grantId: 'grant-0001',
      agent: 'codex',
      accountId: 'acct-a'
    })
  ).rejects.toThrow(/not on this computer/)
  // A login of the wrong kind is refused before anything is written.
  await expect(
    putWorkerAccountGrant(data, {
      grantId: 'grant-0002',
      agent: 'codex',
      accountId: 'acct-a',
      credential: { kind: 'claude-setup-token', token }
    })
  ).rejects.toThrow(/cannot run codex/)
  await expect(
    workerAccountGrantLaunchEnv(data, {
      grantId: 'grant-0002',
      agent: 'codex',
      accountId: 'acct-a'
    })
  ).rejects.toThrow(/not on this computer/)
})
