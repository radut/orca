// The host owner's standing instructions that Orca adds to every new agent session on that host.
import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'
import type { TuiAgent } from '../agent-launch/catalog/tui-agent'

export const SHARED_INSTRUCTIONS_MAX_LENGTH = 8_000

export type SharedInstructionsSettings = {
  sharedInstructionsEnabled?: boolean
  sharedInstructions?: string
  sharedInstructionsForBots?: boolean
}

/** Host-owned (host-owned-settings.ts): the host that starts a session hands them to its agent. */
export const SHARED_INSTRUCTIONS_HOST_SETTINGS = {
  shape: {
    sharedInstructionsEnabled: lazyZodSchema(() => z.boolean()),
    sharedInstructions: lazyZodSchema(() => z.string().max(SHARED_INSTRUCTIONS_MAX_LENGTH)),
    sharedInstructionsForBots: lazyZodSchema(() => z.boolean())
  },
  fallbacks: {
    sharedInstructionsEnabled: true,
    sharedInstructions: '',
    sharedInstructionsForBots: true
  }
}

/** Terminal agents whose launch takes a file for its system prompt; others never get the text. */
export const SHARED_INSTRUCTIONS_TERMINAL_AGENTS: readonly TuiAgent[] = ['claude', 'pi']

/** Chat agents that only read instructions from files in the project folder, which Orca never
 *  writes for these instructions. Kept in step with the ACP launch specs by a test in main. */
export const SHARED_INSTRUCTIONS_CHAT_FOLDER_ONLY_AGENTS: readonly TuiAgent[] = [
  'gemini',
  'qwen-code',
  'goose',
  'hermes',
  'kimi',
  'cline',
  'devin',
  'codebuddy',
  'cursor',
  'muse'
]

/**
 * The text as the agent sees it, or null when none applies. `unattended` is a bot's, an
 * automation's or an orchestration worker's session, which the owner may leave out.
 */
export function sharedInstructionsFor(
  settings: SharedInstructionsSettings,
  unattended: boolean
): string | null {
  if (settings.sharedInstructionsEnabled === false) {
    return null
  }
  if (unattended && settings.sharedInstructionsForBots === false) {
    return null
  }
  const text = normalizeSharedInstructions(settings.sharedInstructions)
  return text ? sharedInstructionsSection(text) : null
}

/** A session's own instructions with the owner's after them; null when neither has any. */
export function withSharedInstructions(
  own: string | null,
  owner: string | null | undefined
): string | null {
  return [own, owner].filter(Boolean).join('\n\n') || null
}

/** Trimmed, without NUL characters (no launch path can carry them), cut to the limit. */
export function normalizeSharedInstructions(value: unknown): string {
  if (typeof value !== 'string') {
    return ''
  }
  const text = value.replaceAll('\u0000', '').trim().slice(0, SHARED_INSTRUCTIONS_MAX_LENGTH)
  // A cut through a surrogate pair would leave half a character.
  return /[\uD800-\uDBFF]$/.test(text) ? text.slice(0, -1) : text
}

function sharedInstructionsSection(text: string): string {
  return [
    "[Standing instructions from this computer's owner, set in Orca for every new session. They add to the project's instruction files (such as AGENTS.md or CLAUDE.md) and to the owner's personal ones, and never replace them. Where they conflict, the project's rules win.]",
    text
  ].join('\n\n')
}
