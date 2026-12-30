/** What a chat code block's Play runs in a new terminal. */

/** A block's text and the shell that runs it. */
export type CodeBlockScript = { script: string; shell: 'bash' | 'zsh' | 'sh' }

// Only blocks labeled as shell: an unlabeled block may be output or prose.
const SHELL_BY_LANGUAGE: ReadonlyMap<string, CodeBlockScript['shell']> = new Map([
  ['bash', 'bash'],
  ['shell', 'bash'],
  ['zsh', 'zsh'],
  ['sh', 'sh']
])

// C0/C1 controls but tab and newline, bidi and zero-width marks, line separators and blank-rendering fillers.
// oxlint-disable-next-line no-control-regex -- Why: these are exactly the characters a script must not carry.
const HIDDEN_CHARACTERS = /[\x00-\x08\x0b-\x1f\x7f-\x9f\p{Cf}\p{Zl}\p{Zp}\u115f\u1160\u3164\uffa0]/u
// Spaces other than the ASCII one render as blanks but can hide padding.
const NON_ASCII_SPACE = /[^\P{Zs} ]/u
// A long blank run can push a command past the block's visible edge.
const PADDING_RUN = /[ \t]{40}/

/** The script a shell block runs; null when it has none or carries characters it doesn't show. */
export function codeBlockTerminalScript(
  code: string,
  language: string | undefined
): CodeBlockScript | null {
  const shell = language ? SHELL_BY_LANGUAGE.get(language.toLowerCase()) : undefined
  if (!shell) {
    return null
  }
  // Only trailing newlines go: a space can end a heredoc delimiter or an escaped argument.
  const script = code.replace(/\r\n?/g, '\n').replace(/\n+$/, '')
  return script.trim() &&
    !HIDDEN_CHARACTERS.test(script) &&
    !NON_ASCII_SPACE.test(script) &&
    !PADDING_RUN.test(script)
    ? { script, shell }
    : null
}

// A line's first word as a program: a lowercase name or a path to one. Prompts ($, >, %), flags,
// capitalized prose and `key: value` output don't match.
const COMMAND_WORD = /^(?:[a-z][a-z0-9._+-]*|~?\.{0,2}\/[\w.+/-]+)(?=\s|$)/
const ENV_PREFIX = /^(?:[A-Za-z_][A-Za-z0-9_]*=\S*\s+)*/
const UNLABELED_LINES_MAX = 30

/** An unlabeled block whose every line starts like a command, as bash; null when any line may be
 *  output or prose. Offered only behind an explicit "Run as shell", never as the block's Play. */
export function unlabeledCodeBlockShellScript(code: string): CodeBlockScript | null {
  const lines = code
    .split(/\r\n?|\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  const commands = lines.filter((line) => !line.startsWith('#'))
  if (commands.length === 0 || lines.length > UNLABELED_LINES_MAX) {
    return null
  }
  return commands.every((line) => COMMAND_WORD.test(line.replace(ENV_PREFIX, '')))
    ? codeBlockTerminalScript(code, 'bash')
    : null
}
