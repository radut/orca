// A terminal agent gets the owner's standing instructions as a file its launch names, so the text
// never enters the command line, the shell's history or the terminal's scrollback.
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readdir, rename, rm, stat, utimes, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { TuiAgent } from '../../shared/agent-launch/catalog/tui-agent'
import type { AgentStartupPlanInputs } from '../../shared/agent-launch/startup/agent-startup-plan-inputs'
import { getProfileUserDataPath } from '../orca-profiles/profile-storage-paths'
import {
  quoteStartupArg,
  resolveStartupShell,
  tokenizeStartupCommand,
  type AgentStartupShell
} from '../../shared/agent-launch/startup/tui-agent-startup-shell'
import {
  SHARED_INSTRUCTIONS_TERMINAL_AGENTS,
  sharedInstructionsFor,
  type SharedInstructionsSettings
} from '../../shared/agent-instructions/shared-instructions'

const FOLDER_NAME = 'shared-instructions'
// A file no launch has named for this long is no running agent's.
const STALE_MS = 7 * 24 * 60 * 60_000

// The user's own system-prompt option wins; the agent would refuse or drop one of the two.
const OWN_PROMPT_OPTION = /^--(append-)?system-prompt(-file)?(=|$)/

/** The flag that hands the agent the file; null for an agent without one. */
function fileFlag(agent: TuiAgent, path: string): string[] | null {
  if (agent === 'claude') {
    return ['--append-system-prompt-file', path]
  }
  if (agent === 'pi') {
    return ['--append-system-prompt', path]
  }
  return null
}

/** One file per text, named by its hash, so concurrent launches never rewrite another's. */
export async function writeSharedInstructionsFile(
  dataDirectory: string,
  text: string
): Promise<string> {
  const folder = join(dataDirectory, FOLDER_NAME)
  await mkdir(folder, { recursive: true, mode: 0o700 })
  const name = `${createHash('sha256').update(text).digest('hex').slice(0, 32)}.md`
  const path = join(folder, name)
  // Same name, same bytes: an existing file is reused, so a reader holding it (or a Windows
  // scanner) never fails this launch's rename; its time moves so pruning leaves it.
  const now = new Date()
  const reused = await utimes(path, now, now).then(
    () => true,
    () => false
  )
  if (!reused) {
    const staged = `${path}.${randomUUID()}`
    await writeFile(staged, text, { encoding: 'utf8', mode: 0o600 })
    await rename(staged, path)
  }
  void pruneStaleFiles(folder, name)
  return path
}

async function pruneStaleFiles(folder: string, keep: string): Promise<void> {
  const now = Date.now()
  for (const entry of await readdir(folder).catch(() => [])) {
    if (entry === keep) {
      continue
    }
    const path = join(folder, entry)
    const info = await stat(path).catch(() => null)
    if (info?.isFile() && now - info.mtimeMs > STALE_MS) {
      await rm(path, { force: true }).catch(() => undefined)
    }
  }
}

export type SharedInstructionsTerminalLaunch = {
  settings: SharedInstructionsSettings
  /** An orchestration worker's launch. */
  unattended: boolean
  /** The agent can read a path written on this computer. */
  readsHostFiles: boolean
  dataDirectory: string
}

/** The launch inputs with the owner's standing instructions added where the agent takes a file. */
export async function withSharedInstructionsArgs<
  I extends { agent: TuiAgent; agentArgs: string | null; shell: AgentStartupShell | undefined }
>(inputs: I, launch: SharedInstructionsTerminalLaunch): Promise<I> {
  if (!launch.readsHostFiles || !SHARED_INSTRUCTIONS_TERMINAL_AGENTS.includes(inputs.agent)) {
    return inputs
  }
  const text = sharedInstructionsFor(launch.settings, launch.unattended)
  if (!text) {
    return inputs
  }
  const shell = resolveStartupShell(process.platform, inputs.shell)
  const tokenized = tokenizeStartupCommand(inputs.agentArgs ?? '', shell)
  if (!tokenized.ok || tokenized.tokens.some((token) => OWN_PROMPT_OPTION.test(token))) {
    return inputs
  }
  const path = await writeSharedInstructionsFile(launch.dataDirectory, text).catch(
    (error: unknown) => {
      // The text never goes in the log: it is the owner's.
      console.warn('[shared-instructions] the terminal agent starts without them', error)
      return null
    }
  )
  const flag = path ? fileFlag(inputs.agent, path) : null
  if (!flag) {
    return inputs
  }
  return {
    ...inputs,
    agentArgs: [...tokenized.tokens, ...flag]
      .map((token) => quoteStartupArg(token, shell))
      .join(' ')
  }
}

/** A host-planned terminal launch: its agent reads the file only when it runs here, under this OS
 *  (not over SSH, nor inside WSL from Windows). */
export function withHostSharedInstructions<I extends AgentStartupPlanInputs>(
  inputs: I,
  settings: SharedInstructionsSettings,
  /** 'orchestration' is a worker's launch, which "Also use for bots and workers" governs. */
  launch: { launchSource?: string }
): Promise<I> {
  return withSharedInstructionsArgs(inputs, {
    settings,
    unattended: launch.launchSource === 'orchestration',
    readsHostFiles: !inputs.isRemote && inputs.platform === process.platform,
    dataDirectory: getProfileUserDataPath()
  })
}
