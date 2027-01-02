/** The resolved `--model <id>` (or `--model=<id>`, or Codex's `-m <id>`) tokens, without any other launch option.
 *  The value of an option in `valueOptions` is skipped, so a prompt that reads `--model=x` names no model. */
export function sessionModelArgs(
  tokens: readonly string[],
  valueOptions: readonly string[] = []
): string[] {
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index]
    if (token.startsWith('--model=')) {
      return [token]
    }
    if ((token === '--model' || token === '-m') && index + 1 < tokens.length) {
      return [token, tokens[index + 1]]
    }
    if (valueOptions.includes(token)) {
      index += 1
    }
  }
  return []
}
