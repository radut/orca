// Agents whose login is one file Orca's code or the agent's docs name, beyond the first set. Each
// keeps its login in memory once started, so a switch reaches its next session.
import { homedir } from 'node:os'
import { join } from 'node:path'
import { getHostKimiHome } from '../../kimi/kimi-runtime-home'
import type { AgentLoginAdapter } from './agent-login-adapters'

const dataHome = (env: NodeJS.ProcessEnv): string =>
  env.XDG_DATA_HOME?.trim() || join(homedir(), '.local', 'share')

function fileAdapter(
  agent: string,
  name: string,
  path: (env: NodeJS.ProcessEnv) => string
): AgentLoginAdapter {
  return { agent, name, loginPath: path, reach: 'next-session' }
}

export const AGENT_LOGIN_FILE_ADAPTERS: readonly AgentLoginAdapter[] = [
  // Google sign-in cache of Gemini CLI.
  fileAdapter('gemini', 'Gemini CLI', () => join(homedir(), '.gemini', 'oauth_creds.json')),
  // Pi's fork, on Pi's account folder variable with its own default.
  fileAdapter('omp', 'OMP', (env) =>
    join(env.PI_CODING_AGENT_DIR?.trim() || join(homedir(), '.omp', 'agent'), 'auth.json')
  ),
  // OpenCode 1.x forks keep sign-ins in `<data>/<name>/auth.json`, as Orca's MiMo hooks read it.
  fileAdapter('kilo', 'Kilo Code', (env) => join(dataHome(env), 'kilo', 'auth.json')),
  fileAdapter('mimo-code', 'MiMo Code', (env) =>
    env.MIMOCODE_HOME?.trim()
      ? join(env.MIMOCODE_HOME.trim(), 'data', 'auth.json')
      : join(dataHome(env), 'mimocode', 'auth.json')
  ),
  {
    // The hosted provider's OAuth file under the Kimi Code home; Windows names it differently.
    ...fileAdapter('kimi', 'Kimi Code', () =>
      join(getHostKimiHome(), 'credentials', 'managed:kimi-code.json')
    ),
    unsupported: (platform) => (platform === 'win32' ? 'unknown-location' : undefined)
  },
  fileAdapter('aug', 'Auggie', () => join(homedir(), '.augment', 'session.json')),
  fileAdapter('hermes', 'Hermes Agent', () => join(homedir(), '.hermes', 'auth.json')),
  fileAdapter('amp', 'Amp', (env) => join(dataHome(env), 'amp', 'secrets.json')),
  fileAdapter('codebuff', 'Codebuff', () =>
    join(homedir(), '.config', 'manicode', 'credentials.json')
  ),
  fileAdapter('cline', 'Cline', () => join(homedir(), '.cline', 'data', 'secrets.json')),
  fileAdapter('mistral-vibe', 'Mistral Vibe', (env) =>
    join(env.VIBE_HOME?.trim() || join(homedir(), '.vibe'), '.env')
  ),
  // The file Orca's GLM Coding Plan meter reads.
  fileAdapter('zcode', 'ZCode', () => join(homedir(), '.zcode', 'v2', 'credentials.json'))
]
