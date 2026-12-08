import { randomBytes } from 'node:crypto'
import { mkdir, readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { readUserClaudeConfigDir } from '../../../claude-accounts/profiles/claude-profile-paths'
import {
  mergeClaudeProfileState,
  selectUnattendedClaudeState
} from '../../../claude-accounts/profiles/setup/claude-profile-state'
import { createExclusively } from '../../../claude/configuration/claude-config-trust-seed'
import { updateClaudeGlobalConfig } from '../../../claude/configuration/claude-folder-trust-file'
import { runSerializedForClaudeConfig } from '../../../claude/configuration/claude-global-config-lock'
import { claudeGlobalConfigFile } from '../../../mcp-servers/agent-configs/agent-mcp-config-locations'

/** A coordinator's Claude home on this host starts past Claude's first-run screens: its workers
 *  run unattended, so a theme picker nobody answers would keep them from ever starting. */
export async function prepareWorkerClaudeHome(home: string): Promise<void> {
  await mkdir(home, { recursive: true, mode: 0o700 })
  try {
    const context = { homeDir: homedir(), env: process.env, platform: process.platform }
    const source = await claudeGlobalConfigFile(context, readUserClaudeConfigDir(process.env))
    await seedClaudeState(
      await claudeGlobalConfigFile(context, home),
      selectUnattendedClaudeState(await readClaudeState(source))
    )
  } catch {
    console.warn(
      '[orchestration] could not seed a worker Claude home; Claude may show first-run screens'
    )
  }
}

async function seedClaudeState(target: string, shared: Record<string, unknown>): Promise<void> {
  const deviceId = randomBytes(32).toString('hex')
  const seed = (config: Record<string, unknown>) =>
    withStartupNoticesAnswered(mergeClaudeProfileState(config, shared), deviceId)
  const contents = `${JSON.stringify(seed({}), null, 2)}\n`
  // Never replaces a file Claude wrote meanwhile: that one gets the state merged in instead.
  const created = await runSerializedForClaudeConfig(target, () =>
    createExclusively(target, contents)
  )
  if (!created) {
    await updateClaudeGlobalConfig(target, (current) => {
      const config = seed(current)
      return JSON.stringify(config) === JSON.stringify(current)
        ? { kind: 'unchanged' }
        : { kind: 'changed', config }
    })
  }
}

/**
 * Claude 2.1.x shows a one-time notice ("Autocompact now defaults to 400k tokens") as a menu over
 * its composer until `lowerAutoWindowAskedOf` lists who saw it: the login's account UUID, else
 * this config's `userID`. A lent login has no account record here, so its `userID` is listed
 * (made now when Claude has not made one yet). No compaction setting is written.
 */
export function withStartupNoticesAnswered(
  config: Record<string, unknown>,
  newDeviceId: string
): Record<string, unknown> {
  const userID = typeof config.userID === 'string' && config.userID ? config.userID : newDeviceId
  const account = config.oauthAccount
  const accountUuid =
    typeof account === 'object' && account !== null && 'accountUuid' in account
      ? account.accountUuid
      : undefined
  const asked = Array.isArray(config.lowerAutoWindowAskedOf) ? config.lowerAutoWindowAskedOf : []
  const seen = [userID, ...(typeof accountUuid === 'string' ? [accountUuid] : [])]
  return {
    ...config,
    userID,
    lowerAutoWindowAskedOf: [...asked, ...seen.filter((id) => !asked.includes(id))]
  }
}

async function readClaudeState(file: string): Promise<Record<string, unknown>> {
  try {
    const value: unknown = JSON.parse(await readFile(file, 'utf8'))
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value))
      : {}
  } catch {
    return {}
  }
}
