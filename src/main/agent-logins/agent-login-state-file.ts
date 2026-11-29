// The login switching record: which agents are converted, their stored logins and the selection.
// Every write goes through one file so the desktop and a headless host on this machine agree.
import { mkdir, readFile } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { z } from 'zod'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import { durableWriteTempPath, writeFileDurable } from '../filesystem/durable-file-write'

const StoredLogin = lazyZodSchema(() =>
  z.object({
    id: z.string().min(1),
    label: z.string(),
    /** `original` is how older versions stored the converted default login; it is renamed on read. */
    source: z.enum(['original', 'added']),
    identity: z.record(z.string(), z.unknown()).optional(),
    /** Who the login signs in as, when the agent says so. */
    accountId: z.string().optional(),
    organizationId: z.string().optional(),
    email: z.string().optional(),
    /** Its place among unnamed accounts: shown as "Account N". */
    ordinal: z.number().optional(),
    exhaustedUntil: z.number().nullable().optional()
  })
)

const AgentRecord = lazyZodSchema(() =>
  z.object({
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
)

const CustomAgent = lazyZodSchema(() =>
  z.object({
    agent: z.string().min(1),
    name: z.string().min(1),
    loginPath: z.string().min(1)
  })
)

const StateFile = lazyZodSchema(() =>
  z.object({
    version: z.literal(1),
    agents: z.record(z.string(), AgentRecord).default({}),
    custom: z.array(CustomAgent).default([])
  })
)

export type AgentLoginStoredLogin = z.infer<typeof StoredLogin>
export type AgentLoginRecord = z.infer<typeof AgentRecord>
export type AgentLoginCustomAgent = z.infer<typeof CustomAgent>
export type AgentLoginStateFile = z.infer<typeof StateFile>

const EMPTY: AgentLoginStateFile = { version: 1, agents: {}, custom: [] }

export async function readAgentLoginState(path: string): Promise<AgentLoginStateFile> {
  try {
    return parseAgentLoginState(await readFile(path, 'utf8'))
  } catch {
    return EMPTY
  }
}

export function loadAgentLoginStateAtStartup(path: string): AgentLoginStateFile {
  try {
    return parseAgentLoginState(readFileSync(path, 'utf8'))
  } catch {
    return EMPTY
  }
}

function parseAgentLoginState(text: string): AgentLoginStateFile {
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

export async function writeAgentLoginState(
  path: string,
  state: AgentLoginStateFile
): Promise<void> {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 })
  await writeFileDurable(
    durableWriteTempPath(path),
    path,
    `${JSON.stringify(state, null, 2)}\n`,
    0o600
  )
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
