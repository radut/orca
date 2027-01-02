import type { NativeChatBlock, NativeChatMessage } from '../../native-chat/native-chat-types'

/** Who, other than the person typing, had Orca send a prompt. */
export type OrcaPromptOrigin = { kind: 'automation'; name: string }

const OPEN = '[Orca: from automation'
const NAME_LIMIT = 80
// The whole first line, so a prompt that merely starts with these words is not labelled.
const ORIGIN_LINE = /^\[Orca: from automation(?: ([^\]\r\n]{1,80}))?\]\r?\n/

function originName(name: string): string {
  return name
    .replace(/[\p{Cc}[\]]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, NAME_LIMIT)
    .trim()
}

/** Text a leading slash command would take as its arguments. */
function startsWithSlashCommand(prompt: string): boolean {
  return /^\/[^\s/]+(?:\s|$)/.test(prompt.trimStart())
}

/** Prefixes Orca's origin line, so the agent and its prompt hooks can tell it was not typed. A blank
 *  prompt or a slash command, which would stop being one, is sent as it is. */
export function withOrcaPromptOrigin(prompt: string, origin: OrcaPromptOrigin): string {
  if (!prompt.trim() || startsWithSlashCommand(prompt)) {
    return prompt
  }
  const name = originName(origin.name)
  return `${OPEN}${name ? ` ${name}` : ''}]\n${prompt}`
}

/** The origin line Orca wrote and the prompt after it; null when the text has none. */
export function readOrcaPromptOrigin(
  text: string
): { origin: OrcaPromptOrigin; rest: string } | null {
  const match = ORIGIN_LINE.exec(text)
  if (!match) {
    return null
  }
  return {
    origin: { kind: 'automation', name: match[1]?.trim() ?? '' },
    rest: text.slice(match[0].length)
  }
}

/** Without a leading origin line, for titles and previews. */
export function withoutOrcaPromptOrigin(text: string): string {
  return readOrcaPromptOrigin(text)?.rest ?? text
}

const shown = new WeakMap<NativeChatMessage, NativeChatMessage>()

/** A person-role row whose first line is Orca's origin line, drawn with `promptOrigin` and without
 *  the line. Rows another agent, a connector or a bot automation sent keep their own labels. */
export function nativeChatMessageWithPromptOrigin(message: NativeChatMessage): NativeChatMessage {
  if (message.role !== 'user' || message.from || message.asker || message.automationRun) {
    return message
  }
  const cached = shown.get(message)
  if (cached) {
    return cached
  }
  const [first, ...others] = message.blocks
  const read = first?.type === 'text' ? readOrcaPromptOrigin(first.text) : null
  const kept: NativeChatBlock[] =
    first?.type === 'text' && read?.rest.trim() ? [{ ...first, text: read.rest }] : []
  const result = read
    ? { ...message, promptOrigin: read.origin, blocks: [...kept, ...others] }
    : message
  shown.set(message, result)
  return result
}
