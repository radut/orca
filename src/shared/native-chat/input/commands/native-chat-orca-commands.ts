// Orca's own `/resume`, `/usage`, `/fork` and `/export` rows, shared by desktop and phone; each client words them.

import type { SlashCommandSuggestion } from './native-chat-slash-commands'

export const NATIVE_CHAT_RESUME_COMMAND = 'resume'

/** Replace the agent's /resume catalog entry with Orca's, and its /usage, /fork and /export with
 *  Orca's where this chat runs them (a description is given). */
export function withNativeChatOrcaCommands(
  commands: readonly SlashCommandSuggestion[],
  copy: {
    resume: string
    resumeArgumentHint?: string
    usage?: string
    fork?: string
    export?: string
    exportArgumentHint?: string
    reload?: string
  }
): SlashCommandSuggestion[] {
  const resume: SlashCommandSuggestion = {
    name: NATIVE_CHAT_RESUME_COMMAND,
    description: copy.resume,
    ...(copy.resumeArgumentHint ? { argumentHint: copy.resumeArgumentHint } : {}),
    // OpenCode's session picker is /sessions; chats reach theirs through this row.
    aliases: ['sessions'],
    orcaOwned: true
  }
  let rows = [...commands]
  for (const name of ['usage', 'fork', 'export', 'reload'] as const) {
    const description = copy[name]
    if (description !== undefined) {
      const argumentHint = name === 'export' ? copy.exportArgumentHint : undefined
      rows = [
        { name, description, ...(argumentHint ? { argumentHint } : {}), orcaOwned: true },
        ...rows.filter((command) => command.name !== name)
      ]
    }
  }
  const at = rows.findIndex(({ name }) => name === NATIVE_CHAT_RESUME_COMMAND)
  return at === -1 ? [...rows, resume] : [...rows.slice(0, at), resume, ...rows.slice(at)]
}
