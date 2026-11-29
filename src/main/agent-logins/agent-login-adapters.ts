// Where each agent keeps its login on this host, and how a running one sees a switch. Only agents
// whose login is one plain file can be switched by link; paths come from Orca's own readers.
import { homedir } from 'node:os'
import { join } from 'node:path'
import type {
  AgentLoginSwitchReach,
  AgentLoginUnsupportedReason
} from '../../shared/agent-logins/agent-login-slot-types'
import {
  readUserClaudeConfigDir,
  resolveClaudeDefaultHome
} from '../claude-accounts/profiles/claude-profile-paths'
import { getSystemCodexHomePath } from '../codex/configuration/homes/codex-home-paths'
import { getOpenCodeAuthFilePath } from '../rate-limits/providers/opencode-go/opencode-go-api-key-source'
import { getGrokAuthPath } from '../rate-limits/providers/grok/grok-auth'
import { AGENT_LOGIN_FILE_ADAPTERS } from './agent-login-file-adapters'
import { claudeGlobalConfigPath } from './agent-login-identity'

export type AgentLoginAdapter = {
  agent: string
  name: string
  loginPath: (env: NodeJS.ProcessEnv) => string
  reach: AgentLoginSwitchReach
  /** The agent's own lock beside its login file, held while Orca swaps the link. */
  lockDir?: (loginPath: string) => string
  unsupported?: (platform: NodeJS.Platform) => AgentLoginUnsupportedReason | undefined
  /** Usage meters Orca reads for this agent's logins. */
  usage?: 'claude' | 'codex'
  /** How a login file names its account; others compare by bytes. */
  identity?: 'claude' | 'codex'
  /** Claude's global config for the default home, which names the default login's account. */
  claudeConfigFile?: (env: NodeJS.ProcessEnv) => Promise<string>
}

const FIRST_ADAPTERS: readonly AgentLoginAdapter[] = [
  {
    agent: 'claude',
    name: 'Claude Code',
    // Claude stats this file before requests and rereads it when its modification time moves.
    loginPath: (env) =>
      join(resolveClaudeDefaultHome(homedir(), readUserClaudeConfigDir(env)), '.credentials.json'),
    reach: 'live',
    lockDir: (loginPath) => join(loginPath, '..', '.storage-write.lock'),
    // macOS keeps Claude's login in the Keychain, not in the file.
    unsupported: (platform) => (platform === 'darwin' ? 'keychain' : undefined),
    usage: 'claude',
    identity: 'claude',
    claudeConfigFile: (env) => claudeGlobalConfigPath(readUserClaudeConfigDir(env), homedir())
  },
  {
    agent: 'codex',
    name: 'Codex',
    loginPath: () => join(getSystemCodexHomePath(), 'auth.json'),
    // A running Codex reloads auth.json only for the account it started with.
    reach: 'next-session',
    usage: 'codex',
    identity: 'codex'
  },
  {
    agent: 'opencode',
    name: 'OpenCode',
    loginPath: (env) => getOpenCodeAuthFilePath(env),
    reach: 'next-session'
  },
  {
    agent: 'grok',
    name: 'Grok',
    loginPath: () => getGrokAuthPath(),
    reach: 'next-session'
  },
  {
    agent: 'pi',
    name: 'Pi',
    loginPath: (env) =>
      join(env.PI_CODING_AGENT_DIR?.trim() || join(homedir(), '.pi', 'agent'), 'auth.json'),
    reach: 'next-session'
  },
  {
    agent: 'qwen-code',
    name: 'Qwen Code',
    loginPath: () => join(homedir(), '.qwen', 'oauth_creds.json'),
    reach: 'next-session'
  }
]

export const AGENT_LOGIN_ADAPTERS: readonly AgentLoginAdapter[] = [
  ...FIRST_ADAPTERS,
  ...AGENT_LOGIN_FILE_ADAPTERS
]

export function customAgentLoginAdapter(entry: {
  agent: string
  name: string
  loginPath: string
}): AgentLoginAdapter {
  return {
    agent: entry.agent,
    name: entry.name,
    loginPath: () => entry.loginPath,
    reach: 'next-session'
  }
}
