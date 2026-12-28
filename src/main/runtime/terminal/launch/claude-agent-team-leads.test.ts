import { afterEach, describe, expect, it, vi } from 'vitest'
import { OrcaRuntimeService } from '../../orca-runtime'
import type * as ShimEnv from './claude-agent-teams-shim-env'
import { LAUNCH_ACCOUNT_GRANT_ENV } from '../../../../shared/agent-accounts/launch-account-pin'

vi.mock('./claude-agent-teams-shim-env', async (importOriginal) => ({
  ...(await importOriginal<typeof ShimEnv>()),
  ensureClaudeAgentTeamsShimDir: async () => '/shim',
  resolveClaudeAgentTeamsShimBin: () => '/bin/orca'
}))

describe('Claude Agent Teams leader auth', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('tells the CLI to drop the inherited OAuth token for a saved account', async () => {
    // The lead's env starts from process.env, so a grant the test runner inherited would skip the account.
    vi.stubEnv(LAUNCH_ACCOUNT_GRANT_ENV, undefined)
    const runtime = new OrcaRuntimeService(null, undefined, {
      prepareClaudeAuth: async () => ({
        configDir: '/homes/b',
        provenance: 'profile:b',
        envPatch: { CLAUDE_CONFIG_DIR: '/homes/b' }
      })
    })

    const launch = await runtime.parts.crew.claudeTeamLeads.prepareLeaderForHandle({
      handle: 'term-1',
      baseEnv: { CLAUDE_CODE_OAUTH_TOKEN: 'account-a', ANTHROPIC_AUTH_TOKEN: 'gateway' },
      prepareAuth: true
    })

    expect(launch.envToDelete).toEqual(['CLAUDE_CODE_OAUTH_TOKEN'])
    expect(launch.env).toMatchObject({ CLAUDE_CONFIG_DIR: '/homes/b' })
    expect(launch.env).not.toHaveProperty('CLAUDE_CODE_OAUTH_TOKEN')
  })
})
