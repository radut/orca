import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { prepareWorkerClaudeHome, withToolResultReads } from './worker-claude-home-setup'

const roots: string[] = []
afterEach(() => {
  vi.unstubAllEnvs()
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
})

function sandbox(): { user: string; grant: string } {
  const root = mkdtempSync(join(tmpdir(), 'worker-claude-home-'))
  roots.push(root)
  const user = join(root, 'user-claude')
  mkdirSync(user)
  // The running user's own config stays out of reach: home and config dir both point here.
  vi.stubEnv('HOME', root)
  vi.stubEnv('USERPROFILE', root)
  vi.stubEnv('CLAUDE_CONFIG_DIR', user)
  return { user, grant: join(root, 'grant', 'claude-home') }
}

// Claude 2.1.x skips its one-time autocompact notice once the asked list names this config's
// account UUID, or else its userID; otherwise it draws a menu over the composer.
function skipsAutocompactNotice(config: Record<string, unknown>): boolean {
  const account = config.oauthAccount
  const accountUuid =
    typeof account === 'object' && account !== null && 'accountUuid' in account
      ? account.accountUuid
      : undefined
  const asked = config.lowerAutoWindowAskedOf
  return Array.isArray(asked) && asked.includes(accountUuid ?? config.userID)
}

it('starts a lent login past first-run screens and the autocompact notice, changing no setting', async () => {
  const { user, grant } = sandbox()
  writeFileSync(join(user, '.claude.json'), JSON.stringify({ theme: 'light', env: { K: 'v' } }))
  await prepareWorkerClaudeHome(grant)
  const fresh = JSON.parse(readFileSync(join(grant, '.claude.json'), 'utf8'))
  expect(fresh).toMatchObject({
    theme: 'light',
    hasCompletedOnboarding: true,
    bypassPermissionsModeAccepted: true
  })
  expect(fresh.env).toBeUndefined()
  expect(fresh.modelSettings).toBeUndefined()
  expect(skipsAutocompactNotice(fresh)).toBe(true)
  const settings = JSON.parse(readFileSync(join(grant, 'settings.json'), 'utf8'))
  expect(settings).toEqual({
    skipDangerousModePermissionPrompt: true,
    permissions: {
      allow: [
        expect.stringMatching(
          /^Read\(\/\/.*\/grant\/claude-home\/projects\/\*\*\/tool-results\/\*\*\)$/
        ),
        expect.stringMatching(/^Read\(\/\/.*\/user-claude\/projects\/\*\*\/tool-results\/\*\*\)$/)
      ]
    }
  })

  // A home Claude already ran in keeps its own userID.
  writeFileSync(join(grant, '.claude.json'), JSON.stringify({ userID: 'abc123', numStartups: 4 }))
  await prepareWorkerClaudeHome(grant)
  const used = JSON.parse(readFileSync(join(grant, '.claude.json'), 'utf8'))
  expect(used).toMatchObject({ userID: 'abc123', numStartups: 4 })
  expect(skipsAutocompactNotice(used)).toBe(true)
})

it('lets a lent home read back only its tool-results folders, never the login beside them', () => {
  const config = withToolResultReads(
    { permissions: { allow: ['Bash(ls)'] } },
    ['/srv/grants/peers/p1/claude-home', '/home/u/.claude'],
    'linux'
  )
  expect(config.permissions).toEqual({
    allow: [
      'Bash(ls)',
      'Read(//srv/grants/peers/p1/claude-home/projects/**/tool-results/**)',
      'Read(//home/u/.claude/projects/**/tool-results/**)'
    ]
  })
  expect(
    withToolResultReads({}, ['C:\\Users\\u\\grant\\claude-home'], 'win32').permissions
  ).toEqual({ allow: ['Read(//c/Users/u/grant/claude-home/projects/**/tool-results/**)'] })
})
