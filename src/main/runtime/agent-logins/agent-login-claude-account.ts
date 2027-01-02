// Claude names its signed-in person in the global config (`oauthAccount`), not in the login file.
// A switch writes the incoming account's entry there, and only a change Orca didn't make (Claude
// signed in again) counts as the person being someone else.
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { updateClaudeGlobalConfig } from '../../claude/configuration/claude-folder-trust-file'
import type { AgentLoginEntry } from './agent-login-catalog'
import type { AgentLoginStoredLogin } from './agent-login-state-file'

type ClaudeAccount = Record<string, unknown>

const isRecord = (value: unknown): value is ClaudeAccount =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** The `oauthAccount` entry of the Claude config at `configFile`; undefined when none. */
export async function readClaudeAccount(configFile: string): Promise<ClaudeAccount | undefined> {
  try {
    const config: unknown = JSON.parse(await readFile(configFile, 'utf8'))
    const account = isRecord(config) ? config.oauthAccount : undefined
    return isRecord(account) ? account : undefined
  } catch {
    return undefined
  }
}

/** Stable across key order; 'none' when the config names nobody. */
export function claudeAccountDigest(account: ClaudeAccount | undefined): string {
  if (!account) {
    return 'none'
  }
  return createHash('sha256').update(canonical(account)).digest('hex')
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonical).join(',')}]`
  }
  if (isRecord(value)) {
    const keys = Object.keys(value).sort()
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}

/** Who `entry` signs in as: kept with a stored login, or in a saved account's own config. */
export async function entryClaudeAccount(
  entry: AgentLoginEntry,
  stored: AgentLoginStoredLogin | undefined
): Promise<ClaudeAccount | undefined> {
  if (stored?.oauthAccount) {
    return stored.oauthAccount
  }
  return entry.claudeConfigFile ? readClaudeAccount(entry.claudeConfigFile) : undefined
}

/** Name `account` in the live config, that key only, under Claude's own config lock. */
export async function placeClaudeAccount(
  configFile: string,
  account: ClaudeAccount
): Promise<void> {
  const wanted = claudeAccountDigest(account)
  const outcome = await updateClaudeGlobalConfig(configFile, (config) =>
    claudeAccountDigest(isRecord(config.oauthAccount) ? config.oauthAccount : undefined) === wanted
      ? { kind: 'unchanged' }
      : { kind: 'changed', config: { ...config, oauthAccount: account } }
  )
  if (outcome === 'locked' || outcome === 'unreadable') {
    console.warn(`[agent-logins] Could not name the new Claude account in its config: ${outcome}`)
  }
}

/** What a login saved from the agent's own file carries for Claude: the person the config names,
 *  and the digest a later change is measured against. Nothing for other agents. */
export async function capturedClaudeAccount(configFile: string | undefined): Promise<{
  login: { oauthAccount?: ClaudeAccount }
  record: { liveAccountDigest?: string }
}> {
  if (!configFile) {
    return { login: {}, record: {} }
  }
  const account = await readClaudeAccount(configFile)
  return {
    login: account ? { oauthAccount: account } : {},
    record: { liveAccountDigest: claudeAccountDigest(account) }
  }
}
