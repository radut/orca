// The one place `orca tui` hands the terminal to an item: `orca terminal attach`, and
// `orca chat attach` once this build has it; a read-only copy stands in until then.
import type { RuntimeClient } from '../../runtime/client'
import { dispatch, HANDLER_COMMAND_KEYS } from '../../dispatch/dispatch'
import type { RuntimeTerminalRead } from '../../../shared/terminal/runtime/runtime-terminal-contracts'
import type { AgentReadResult } from '../../../shared/agent-conversations/agent-conversation-contracts'
import { ORCA_SESSION_ADDRESS_PREFIX } from '../../../shared/agent-session/identity/orca-session-address-prefix'
import { cleanBlock } from '../render/tui-text-sanitize'
import { chatPreviewLines } from '../data/tui-preview-lines'
import { waitForEnter } from './tui-outside-screen'
import { reportCliError } from '../../output/cli-error'
import { findCommandSpec } from '../../arguments/args'

export type TuiOpenTarget =
  | { kind: 'terminal'; handle: string; title: string }
  | { kind: 'chat'; sessionId: string; orcaSessionId: string | null; title: string }

export type TuiOpenContext = { client: RuntimeClient; cwd: string }

/** Runs on the normal screen with cooked input; returns once the user detaches. */
export async function openTuiItem(target: TuiOpenTarget, ctx: TuiOpenContext): Promise<void> {
  const flags = await attachFlags(target)
  if (!flags) {
    await showReadOnly(target, ctx.client)
    return
  }
  const path = target.kind === 'terminal' ? ['terminal', 'attach'] : ['chat', 'attach']
  try {
    await dispatch(path, { flags, client: ctx.client, cwd: ctx.cwd, json: false })
  } catch (error) {
    reportCliError(error, false, { commandPath: path })
    await waitForEnter('Press Enter to return to orca tui.')
  } finally {
    // The view's own exit code is decided when it quits, not by an attach.
    process.exitCode = undefined
  }
}

/** Arguments for the attach command, or null while this build has none for the item. */
async function attachFlags(target: TuiOpenTarget): Promise<Map<string, string | boolean> | null> {
  if (target.kind === 'terminal') {
    return HANDLER_COMMAND_KEYS.has('terminal attach')
      ? new Map([['terminal', target.handle]])
      : null
  }
  if (!HANDLER_COMMAND_KEYS.has('chat attach') || !target.orcaSessionId) {
    return null
  }
  // `orca chat attach <orca_session_id>`: the ID goes to whatever its spec names the positional.
  const { COMMAND_SPECS } = await import('../../specs/index.js')
  const positional = findCommandSpec(COMMAND_SPECS, ['chat', 'attach'])?.positionalArgs?.[0]
  return positional ? new Map([[positional, target.orcaSessionId]]) : null
}

async function showReadOnly(target: TuiOpenTarget, client: RuntimeClient): Promise<void> {
  const out = process.stdout
  out.write(`${cleanBlock(target.title)}\n\n`)
  if (target.kind === 'terminal') {
    const read = await client.call<{ terminal: RuntimeTerminalRead }>('terminal.read', {
      terminal: target.handle,
      screen: true
    })
    out.write(`${read.result.terminal.tail.map((line) => cleanBlock(line)).join('\n')}\n`)
  } else if (target.orcaSessionId) {
    const read = await client.call<AgentReadResult>('agent.read', {
      id: `${ORCA_SESSION_ADDRESS_PREFIX}${target.orcaSessionId}`,
      limit: 50
    })
    out.write(
      `${chatPreviewLines(read.result, null)
        .map((line) => line.text)
        .join('\n')}\n`
    )
  }
  out.write(
    `\nThis build of orca cannot attach to a ${target.kind} yet, so this is a read-only copy.\n`
  )
  await waitForEnter('Press Enter to return to orca tui.')
}
