// `/secret:<NAME>` puts a project secret's `${NAME}` reference in the prompt, never its value: the
// agent's host already injects runtime secrets into the agent's environment at launch, so the value
// never reaches the model provider, the transcript, drafts or prompt history.

import type { ProjectSecretDeclaration } from '../../../project/project-config-types'
import type { SlashCommandSuggestion } from './native-chat-slash-commands'

const SECRET_COMMAND_PREFIX = 'secret:'
const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/

/** Declared names the host injects into a running agent, in declaration order. */
export function runtimeSecretNames(
  declarations: readonly ProjectSecretDeclaration[] | undefined
): string[] {
  const names = (declarations ?? [])
    .filter(({ name, stage }) => ENV_NAME.test(name) && (stage ?? 'runtime') !== 'build')
    .map(({ name }) => name)
  return [...new Set(names)]
}

export function nativeChatSecretFromCommand(name: string | null | undefined): string | null {
  if (!name?.startsWith(SECRET_COMMAND_PREFIX)) {
    return null
  }
  const secret = name.slice(SECRET_COMMAND_PREFIX.length)
  return ENV_NAME.test(secret) ? secret : null
}

export function nativeChatSecretReferenceToken(name: string): string {
  return `\${${name}}`
}

/** The rows show only once the typed `/` query heads for `secret`, so `/` alone lists no secrets. */
export function withNativeChatSecretRows(
  commands: readonly SlashCommandSuggestion[],
  names: readonly string[],
  query: string | null,
  describe: (name: string) => string
): readonly SlashCommandSuggestion[] {
  const typed = query?.toLowerCase() ?? ''
  if (
    names.length === 0 ||
    typed === '' ||
    !(SECRET_COMMAND_PREFIX.startsWith(typed) || typed.startsWith(SECRET_COMMAND_PREFIX))
  ) {
    return commands
  }
  const rows = names.map((name): SlashCommandSuggestion => ({
    name: `${SECRET_COMMAND_PREFIX}${name}`,
    description: describe(name),
    orcaOwned: true
  }))
  return [...commands, ...rows]
}
