import { randomBytes, randomUUID } from 'node:crypto'
import { readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { getAppEnvironment } from '../../../../shared/app-lifecycle/app-environment'
import {
  buildShellCommandFromArgv,
  quoteStartupArg,
  type AgentStartupShell
} from '../../../../shared/agent-launch/startup/tui-agent-startup-shell'
import { quoteCmdDoubleQuoted } from '../../../../shared/shell/launch/shell-argument-quoting'
import {
  PROGRAM_RESUME_MAX_ARGV,
  PROGRAM_RESUME_MAX_REPORT_BYTES,
  PROGRAM_RESUME_OSC_PREFIX,
  verifyProgramResumeBody
} from './program-resume-protocol'

export const PROGRAM_RESUME_TOKEN_ENV = 'OSC7577_TOKEN'
const RECORDS_FILE = 'program-resume-records.json'
const RECORD_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000
const PROMPT_START = '\x1b]133;A'

type ProgramResumeRecord = {
  argv: string[]
  cwd: string | null
  pid: number
  time: number
  /** The SSH target the program ran on; null for this machine. Resume never crosses hosts. */
  connectionId: string | null
  savedAt: number
}

const tokensByPaneKey = new Map<string, string>()
// Only frames split across chunks wait here; the next chunk always takes them back.
const pendingByPtyId = new Map<string, string>()
const MAX_PENDING_PTYS = 256
let records: Promise<Map<string, ProgramResumeRecord>> | null = null
let saving: Promise<void> = Promise.resolve()

function recordsPath(): string {
  return join(getAppEnvironment().getPath('userData'), RECORDS_FILE)
}

function isSavedRecord(value: unknown, cutoff: number): value is ProgramResumeRecord {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const [argv, cwd, pid, time, connectionId, savedAt]: unknown[] = [
    'argv',
    'cwd',
    'pid',
    'time',
    'connectionId',
    'savedAt'
  ].map((key) => Reflect.get(value, key))
  return (
    Array.isArray(argv) &&
    argv.length > 0 &&
    argv.length <= PROGRAM_RESUME_MAX_ARGV &&
    argv.every((arg) => typeof arg === 'string') &&
    (cwd === null || typeof cwd === 'string') &&
    typeof pid === 'number' &&
    typeof time === 'number' &&
    (connectionId === null || typeof connectionId === 'string') &&
    typeof savedAt === 'number' &&
    savedAt > cutoff
  )
}

async function readRecords(): Promise<Map<string, ProgramResumeRecord>> {
  const loaded = new Map<string, ProgramResumeRecord>()
  try {
    const saved: unknown = JSON.parse(await readFile(recordsPath(), 'utf8'))
    const cutoff = Date.now() - RECORD_MAX_AGE_MS
    for (const [paneKey, value] of Object.entries(saved ?? {})) {
      if (isSavedRecord(value, cutoff)) {
        loaded.set(paneKey, value)
      }
    }
  } catch {
    // Missing or unreadable: start with no records.
  }
  return loaded
}

function loadRecords(): Promise<Map<string, ProgramResumeRecord>> {
  return (records ??= readRecords())
}

async function writeRecords(store: Map<string, ProgramResumeRecord>): Promise<void> {
  const target = recordsPath()
  const temp = `${target}.${randomUUID()}.tmp`
  try {
    // Spec: saved records must not be readable or writable by other users.
    await writeFile(temp, JSON.stringify(Object.fromEntries(store)), { mode: 0o600 })
    await rename(temp, target)
  } catch (error) {
    await rm(temp, { force: true }).catch(() => {})
    console.warn('[program-resume] could not save records', error)
  }
}

/** Every change is written at once, one write at a time, each with the latest records. */
function saveRecords(store: Map<string, ProgramResumeRecord>): void {
  saving = saving.then(() => writeRecords(store))
}

/** Applies record changes in arrival order once the saved records are loaded. */
function updateRecords(change: (store: Map<string, ProgramResumeRecord>) => boolean): void {
  void loadRecords().then((store) => {
    if (change(store)) {
      saveRecords(store)
    }
  })
}

function dropRecord(paneKey: string, pid?: number | null): void {
  updateRecords((store) => {
    const record = store.get(paneKey)
    return Boolean(record && (pid === undefined || record.pid === pid) && store.delete(paneKey))
  })
}

/** The pane's OSC7577_TOKEN, minted once per pane so reattached shells keep theirs; null as root. */
export function programResumeTokenForPane(paneKey: string): string | null {
  // Spec: a terminal running as root must not accept reports without an explicit opt-in.
  if (process.getuid?.() === 0) {
    return null
  }
  let token = tokensByPaneKey.get(paneKey)
  if (!token) {
    token = randomBytes(32).toString('base64url')
    tokensByPaneKey.set(paneKey, token)
  }
  return token
}

function applyReport(body: string, paneKeys: readonly string[], connectionId: string | null) {
  const now = Date.now()
  for (const paneKey of paneKeys) {
    const token = tokensByPaneKey.get(paneKey)
    if (!token) {
      continue
    }
    const verdict = verifyProgramResumeBody(body, token, Math.floor(now / 1000))
    if (verdict.kind === 'ignored') {
      continue
    }
    if (verdict.kind === 'rejected' || verdict.kind === 'clear') {
      dropRecord(paneKey, verdict.pid)
      return
    }
    const { pid, time, argv, cwd } = verdict
    updateRecords((store) => {
      const previous = store.get(paneKey)
      if (previous?.pid === pid && time < previous.time) {
        return false
      }
      store.set(paneKey, { argv, cwd, pid, time, connectionId, savedAt: now })
      return true
    })
    return
  }
}

function findTerminator(data: string, from: number): { index: number; length: number } | null {
  for (let index = from; index < data.length; index++) {
    const code = data.charCodeAt(index)
    if (code === 0x07) {
      return { index, length: 1 }
    }
    if (code === 0x1b && index + 1 < data.length) {
      return { index, length: data.charCodeAt(index + 1) === 0x5c ? 2 : 0 }
    }
  }
  return null
}

/**
 * Reads OSC 7577 reports and shell prompt marks from live PTY output. `paneKeys` are the keys the
 * PTY may have been spawned under; the report's MAC picks the one whose token signed it.
 */
export function ingestProgramResumeOutput(
  ptyId: string,
  data: string,
  connectionId: string | null,
  candidatePaneKeys: () => readonly (string | null | undefined)[]
): void {
  const carried = pendingByPtyId.get(ptyId) ?? ''
  if (!carried && !data.includes('\x1b]')) {
    if (data.endsWith('\x1b')) {
      pendingByPtyId.set(ptyId, '\x1b')
    }
    return
  }
  pendingByPtyId.delete(ptyId)
  if (pendingByPtyId.size >= MAX_PENDING_PTYS) {
    // Bounds frames left behind by PTYs that exited mid-report.
    pendingByPtyId.delete(pendingByPtyId.keys().next().value!)
  }
  const combined = carried + data
  let keys: string[] | null = null
  const paneKeys = (): string[] =>
    (keys ??= [...new Set(candidatePaneKeys())].filter((key): key is string => Boolean(key)))
  let cursor = 0
  while (cursor < combined.length) {
    const esc = combined.indexOf('\x1b]', cursor)
    if (esc === -1) {
      if (combined.endsWith('\x1b')) {
        pendingByPtyId.set(ptyId, '\x1b')
      }
      break
    }
    if (combined.startsWith(PROMPT_START, esc)) {
      // A new shell prompt means the reporting program has exited back to the shell.
      const next = combined.charCodeAt(esc + PROMPT_START.length)
      if (next === 0x07 || next === 0x1b || next === 0x3b) {
        for (const paneKey of paneKeys()) {
          dropRecord(paneKey)
        }
      }
      cursor = esc + PROMPT_START.length
      continue
    }
    if (!combined.startsWith(PROGRAM_RESUME_OSC_PREFIX, esc)) {
      const tail = combined.slice(esc)
      if (tail.length < PROGRAM_RESUME_OSC_PREFIX.length) {
        if (PROGRAM_RESUME_OSC_PREFIX.startsWith(tail) || PROMPT_START.startsWith(tail)) {
          pendingByPtyId.set(ptyId, tail)
        }
        break
      }
      cursor = esc + 2
      continue
    }
    const bodyStart = esc + PROGRAM_RESUME_OSC_PREFIX.length
    const terminator = findTerminator(combined, bodyStart)
    const limit = PROGRAM_RESUME_MAX_REPORT_BYTES - PROGRAM_RESUME_OSC_PREFIX.length
    if (!terminator) {
      if (combined.length - bodyStart <= limit) {
        pendingByPtyId.set(ptyId, combined.slice(esc))
      }
      break
    }
    const body = combined.slice(bodyStart, terminator.index)
    // Byte cap: oversized reports are ignored and the previous record stays.
    // A frame cut short by another escape (length 0) was aborted, not sent.
    const complete = terminator.length > 0 && body !== '?'
    if (complete && Buffer.byteLength(body, 'utf8') + terminator.length <= limit) {
      applyReport(body, paneKeys(), connectionId)
    }
    cursor = terminator.index + Math.max(terminator.length, 1)
  }
}

// Spec: a shown command must be escaped, since bidi and invisible format characters can mislead.
function escapeForDisplay(value: string): string {
  return value.replace(
    /[\u061c\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g,
    (char) => `\\u{${char.codePointAt(0)!.toString(16)}}`
  )
}

function withWorkingDirectory(command: string, cwd: string, shell: AgentStartupShell): string {
  const dir = quoteStartupArg(cwd, shell)
  if (shell === 'powershell') {
    // A failed Set-Location stops the line, so the program never starts in the wrong folder.
    return `Set-Location -LiteralPath ${dir} -ErrorAction Stop; ${command}`
  }
  if (shell === 'cmd') {
    return `cd /d ${quoteCmdDoubleQuoted(cwd)} && ${command}`
  }
  return `cd ${dir} && ${command}`
}

/**
 * Spawn options that rerun a lost pane's declared program. Only a pane with no command of its own
 * (agent resumes win); hosts run it only when they create the shell, never on reattach.
 */
export async function programResumeSpawnOptions(
  spawnOptions: { command?: string },
  input: {
    args: { connectionId?: string | null; replacesPtyId?: unknown }
    paneKey: string | null | undefined
    preAdoptedStablePane: boolean
  },
  shell: AgentStartupShell
): Promise<{ command: string; startupNotice: string } | null> {
  if (
    spawnOptions.command !== undefined ||
    input.preAdoptedStablePane ||
    input.args.replacesPtyId
  ) {
    return null
  }
  const store = await loadRecords()
  const launch = programResumeLaunchForPane(
    input.paneKey ? store.get(input.paneKey) : undefined,
    input.args.connectionId ?? null,
    shell
  )
  return launch && { command: launch.command, startupNotice: launch.notice }
}

/** The startup command and notice that resume a lost pane's declared program, or null. */
function programResumeLaunchForPane(
  record: ProgramResumeRecord | undefined,
  connectionId: string | null,
  shell: AgentStartupShell
): { command: string; notice: string } | null {
  if (!record || record.connectionId !== connectionId) {
    return null
  }
  // `command` skips shell functions and aliases so the PATH program runs.
  const program = buildShellCommandFromArgv(record.argv, shell)
  const run = shell === 'posix' ? `command ${program}` : program
  const display = record.argv.map((arg) => escapeForDisplay(JSON.stringify(arg))).join(' ')
  return {
    command: record.cwd ? withWorkingDirectory(run, record.cwd, shell) : run,
    notice:
      `\r\n[orca] Resuming the command this terminal's program declared (OSC 7577)` +
      `${record.cwd ? ` in ${escapeForDisplay(JSON.stringify(record.cwd))}` : ''}: ${display}\r\n`
  }
}
