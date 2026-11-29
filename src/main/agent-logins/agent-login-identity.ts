// Who a login file signs in as, so a converted default login lands on the saved account it already
// is instead of a row of its own. Ids decide where an agent names them; same bytes decide otherwise.
import { createHash } from 'node:crypto'
import { access, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { resolveClaudeGlobalConfigFile } from '../claude/configuration/claude-folder-trust-file'
import { readCodexAuthIdentity } from '../codex-accounts/credentials/codex-auth-identity'

export type AgentLoginIdentity = {
  /** The provider's account id (Claude accountUuid, Codex account id). */
  accountId?: string
  /** Claude's organization, which tells two seats of one email apart. */
  organizationId?: string
  email?: string
  /** SHA-256 of the login file, for agents that name no account. */
  digest?: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined

/** Claude's global config for `configDir` (unset: the default home), as Claude picks it. */
export async function claudeGlobalConfigPath(
  configDir: string | undefined,
  userHome: string
): Promise<string> {
  const legacy = join(configDir ?? join(userHome, '.claude'), '.config.json').normalize('NFC')
  const legacyExists = await access(legacy).then(
    () => true,
    () => false
  )
  return resolveClaudeGlobalConfigFile({
    env: { CLAUDE_CONFIG_DIR: configDir },
    homeDir: userHome,
    style: process.platform === 'win32' ? 'win32' : 'posix',
    exists: (path) => legacyExists && path === legacy
  })
}

async function claudeIdentity(configFile: string): Promise<AgentLoginIdentity> {
  try {
    const config: unknown = JSON.parse(await readFile(configFile, 'utf8'))
    const account = isRecord(config) ? config.oauthAccount : undefined
    if (!isRecord(account)) {
      return {}
    }
    const accountId = text(account.accountUuid)
    const organizationId = text(account.organizationUuid)
    const email = text(account.emailAddress)
    return {
      ...(accountId ? { accountId } : {}),
      ...(organizationId ? { organizationId } : {}),
      ...(email ? { email } : {})
    }
  } catch {
    return {}
  }
}

/** What `loginFile` (and, for Claude, the config file beside it) says about its account. */
export async function readAgentLoginIdentity(
  kind: 'claude' | 'codex' | undefined,
  loginFile: string,
  claudeConfigFile?: string
): Promise<AgentLoginIdentity> {
  const bytes = await readFile(loginFile).catch(() => null)
  const digest = bytes ? createHash('sha256').update(bytes).digest('hex') : undefined
  const named: AgentLoginIdentity =
    kind === 'claude' && claudeConfigFile
      ? await claudeIdentity(claudeConfigFile)
      : kind === 'codex' && bytes
        ? codexIdentity(bytes.toString('utf8'))
        : {}
  return { ...named, ...(digest ? { digest } : {}) }
}

function codexIdentity(contents: string): AgentLoginIdentity {
  const identity = readCodexAuthIdentity(contents)
  return {
    ...(identity?.providerAccountId ? { accountId: identity.providerAccountId } : {}),
    ...(identity?.email ? { email: identity.email } : {})
  }
}

/** Same account when both name one (tokens refresh, so bytes differ); otherwise same bytes. */
export function isSameAgentLogin(a: AgentLoginIdentity, b: AgentLoginIdentity): boolean {
  if (a.accountId && b.accountId) {
    return a.accountId === b.accountId
  }
  if (a.email && b.email) {
    return (
      a.email.toLowerCase() === b.email.toLowerCase() &&
      (!a.organizationId || !b.organizationId || a.organizationId === b.organizationId)
    )
  }
  return Boolean(a.digest && b.digest && a.digest === b.digest)
}
