// The login switching record: which agents are converted, their stored logins and the selection.
// Every write goes through one file so the desktop and a headless host on this machine agree.
import { readFileSync } from 'node:fs'
import { z } from 'zod'
import { writeFileAtomically } from '../filesystem/atomic-file-publication'

const StoredLogin = z.object({
  id: z.string().min(1),
  label: z.string(),
  source: z.enum(['original', 'added']),
  /** Claude's `oauthAccount`, restored to its global config while this login is selected. */
  identity: z.record(z.string(), z.unknown()).optional(),
  exhaustedUntil: z.number().nullable().optional()
})

const AgentRecord = z.object({
  adopted: z.boolean(),
  autoSwitch: z.boolean().default(false),
  activeLoginId: z.string().nullable(),
  /** When the link last moved: an earlier reading of the current account is the previous login's. */
  switchedAt: z.number().optional(),
  logins: z.array(StoredLogin).default([]),
  /** Saved-account usage seen exhausted, by account id. */
  accountExhaustedUntil: z.record(z.string(), z.number().nullable()).default({}),
  /** All logins were used up and the person was told; cleared when one has usage again. */
  allExhaustedNotifiedAt: z.number().optional()
})

const CustomAgent = z.object({
  agent: z.string().min(1),
  name: z.string().min(1),
  loginPath: z.string().min(1)
})

const StateFile = z.object({
  version: z.literal(1),
  agents: z.record(z.string(), AgentRecord).default({}),
  custom: z.array(CustomAgent).default([])
})

export type AgentLoginStoredLogin = z.infer<typeof StoredLogin>
export type AgentLoginRecord = z.infer<typeof AgentRecord>
export type AgentLoginCustomAgent = z.infer<typeof CustomAgent>
export type AgentLoginStateFile = z.infer<typeof StateFile>

const EMPTY: AgentLoginStateFile = { version: 1, agents: {}, custom: [] }

export function readAgentLoginState(path: string): AgentLoginStateFile {
  let text: string
  try {
    text = readFileSync(path, 'utf8')
  } catch {
    return EMPTY
  }
  try {
    const parsed = StateFile.safeParse(JSON.parse(text))
    if (parsed.success) {
      return parsed.data
    }
    console.warn('[agent-logins] Ignoring an unreadable login switching record:', parsed.error)
  } catch (error) {
    console.warn('[agent-logins] Ignoring an unreadable login switching record:', error)
  }
  return EMPTY
}

export function writeAgentLoginState(path: string, state: AgentLoginStateFile): void {
  writeFileAtomically(path, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 })
}

export function emptyAgentLoginRecord(): AgentLoginRecord {
  return {
    adopted: false,
    autoSwitch: false,
    activeLoginId: null,
    logins: [],
    accountExhaustedUntil: {}
  }
}
