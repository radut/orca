import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { LAUNCH_ACCOUNT_GRANT_ENV } from '../../../../shared/agent-accounts/launch-account-pin'
import { CLAUDE_AUTH_ENV_VARS } from '../../../claude-accounts/runtime-auth/environment'
import {
  parseGrantMarker,
  readStoredGrant,
  RELAY_CODEX_TOKEN_ENV,
  workerClaudeHome
} from './worker-account-grant-store'

/**
 * The last step before a granted launch spawns: put the grant's login into the process env, which
 * Orca never captures, and drop every competing Claude login so the grant is the one that runs.
 * A grant that is gone (revoked or cleaned up) refuses the launch instead of running another login.
 */
export async function applyGrantedLaunchLogin(
  env: Record<string, string>,
  userDataPath: string
): Promise<void> {
  const marker = env[LAUNCH_ACCOUNT_GRANT_ENV]
  if (marker === undefined) {
    return
  }
  const grant = parseGrantMarker(marker)
  const stored = grant ? await readStoredGrant(userDataPath, grant.peer, grant.grantId) : null
  if (!stored?.token || (stored.agent !== 'claude' && !stored.relayUrl)) {
    throw new Error('The account this worker was given is no longer on this computer.')
  }
  for (const key of [...CLAUDE_AUTH_ENV_VARS, 'OPENAI_API_KEY']) {
    delete env[key]
  }
  // A /login typed in a worker would leave a refreshable login every granted account then shares.
  await rm(join(workerClaudeHome(userDataPath, stored.peer), '.credentials.json'), { force: true })
  if (!stored.relayUrl) {
    env.CLAUDE_CODE_OAUTH_TOKEN = stored.token
  } else if (stored.agent === 'claude') {
    env.ANTHROPIC_AUTH_TOKEN = stored.token
  } else {
    env[RELAY_CODEX_TOKEN_ENV] = stored.token
  }
}
