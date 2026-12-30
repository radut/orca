// Every login an agent can switch to: its stored logins (the converted default, ones added here) and,
// for Claude and Codex, Orca's saved accounts, whose own login file is the copy Orca switches to.
import { access } from 'node:fs/promises'
import { basename, join } from 'node:path'
import type { AgentLoginView } from '../../shared/agent-logins/agent-login-slot-types'
import type { AgentLoginRecord } from './agent-login-state-file'
import { isAgentLoginExhausted, type AgentLoginReading } from './agent-login-usage'

/** A saved account whose login file Orca already keeps in its own folder. */
export type AgentLoginAccount = {
  id: string
  label: string
  loginFile: string
  /** Claude's global config beside the login, which names the signed-in person. */
  claudeConfigFile?: string
}

export type AgentLoginEntry = AgentLoginView & {
  loginFile: string
  claudeConfigFile?: string
}

export function storedLoginFile(
  root: string,
  agent: string,
  loginId: string,
  loginPath: string
): string {
  return join(root, agent, loginId, basename(loginPath))
}

const fileExists = (path: string): Promise<boolean> =>
  access(path).then(
    () => true,
    () => false
  )

export async function agentLoginEntries(args: {
  root: string
  agent: string
  loginPath: string
  record: AgentLoginRecord
  accounts: readonly AgentLoginAccount[]
  readings: ReadonlyMap<string, AgentLoginReading>
  now: number
}): Promise<AgentLoginEntry[]> {
  const { record, readings, now } = args
  const exhausted = (id: string, stored: number | null | undefined) => {
    const reading = readings.get(id)
    const current = reading ? reading.exhaustedUntil : stored
    const held = record.chatExhaustedUntil?.[id]
    const until = typeof held === 'number' && held > now ? Math.max(held, current ?? 0) : current
    return isAgentLoginExhausted(until, now) ? { exhaustedUntil: until ?? null } : {}
  }
  const stored: AgentLoginEntry[] = await Promise.all(
    record.logins.map(async (login) => {
      const loginFile = storedLoginFile(args.root, args.agent, login.id, args.loginPath)
      return {
        id: login.id,
        label: login.label,
        source: login.source,
        signedIn: await fileExists(loginFile),
        usage: readings.get(login.id)?.windows ?? [],
        ...exhausted(login.id, login.exhaustedUntil),
        ...(login.ordinal !== undefined ? { ordinal: login.ordinal } : {}),
        loginFile
      }
    })
  )
  const accounts: AgentLoginEntry[] = await Promise.all(
    args.accounts.map(async (account): Promise<AgentLoginEntry> => ({
      id: account.id,
      label: account.label,
      source: 'account',
      signedIn: await fileExists(account.loginFile),
      usage: readings.get(account.id)?.windows ?? [],
      ...exhausted(account.id, record.accountExhaustedUntil[account.id]),
      loginFile: account.loginFile,
      ...(account.claudeConfigFile ? { claudeConfigFile: account.claudeConfigFile } : {})
    }))
  )
  // Saved accounts first, then the ones kept here, in the order they came.
  return [...accounts, ...stored]
}

/** The next login with usage after `fromId`, in list order, wrapping around. */
export function nextAgentLoginWithUsage(
  logins: readonly AgentLoginEntry[],
  fromId: string | null,
  now = Date.now()
): AgentLoginEntry | null {
  const start = Math.max(
    0,
    logins.findIndex((login) => login.id === fromId)
  )
  for (let step = 1; step <= logins.length; step++) {
    const login = logins.at((start + step) % logins.length)
    if (
      login &&
      login.id !== fromId &&
      login.signedIn &&
      login.usage.some(
        (window) => window.usedPercent < 100 || (window.resetsAt !== null && window.resetsAt <= now)
      ) &&
      !('exhaustedUntil' in login)
    ) {
      return login
    }
  }
  return null
}

/** When the first used-up login has usage again; null when no reset time is known. */
export function earliestAgentLoginReset(
  logins: readonly { exhaustedUntil?: number | null }[]
): number | null {
  const resets = logins
    .map((login) => login.exhaustedUntil)
    .filter((until): until is number => typeof until === 'number')
  return resets.length > 0 ? Math.min(...resets) : null
}
