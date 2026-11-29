// Claude names the signed-in person in its global config (`oauthAccount`), apart from the login
// file. A switch carries that name along so Claude and Orca show who is signed in now.
import { homedir } from 'node:os'
import { readClaudeProfileObject } from '../claude-accounts/profiles/claude-profile-paths'
import { claudeStateFile } from '../claude-accounts/sign-in/claude-account-folder'
import { updateClaudeGlobalConfig } from '../claude/configuration/claude-folder-trust-file'

const IDENTITY_KEY = 'oauthAccount'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** The default Claude config file, where a converted Claude reads who is signed in. */
export function defaultClaudeStateFile(userConfigDir: string | undefined): string {
  return claudeStateFile(userConfigDir, homedir())
}

export function readClaudeIdentity(stateFile: string): Record<string, unknown> | undefined {
  const read = readClaudeProfileObject(stateFile)
  if (read.kind !== 'present') {
    return undefined
  }
  const identity = read.value[IDENTITY_KEY]
  return isRecord(identity) ? identity : undefined
}

export async function writeClaudeIdentity(
  stateFile: string,
  identity: Record<string, unknown> | undefined
): Promise<void> {
  const outcome = await updateClaudeGlobalConfig(stateFile, (config) => {
    if (JSON.stringify(config[IDENTITY_KEY]) === JSON.stringify(identity)) {
      return { kind: 'unchanged' }
    }
    const { [IDENTITY_KEY]: _previous, ...rest } = config
    return { kind: 'changed', config: identity ? { ...rest, [IDENTITY_KEY]: identity } : rest }
  })
  if (outcome !== 'updated' && outcome !== 'unchanged') {
    console.warn('[agent-logins] Claude still names the previous login:', outcome)
  }
}
