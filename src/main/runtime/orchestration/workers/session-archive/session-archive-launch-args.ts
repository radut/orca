// The launch flags a resume elsewhere may carry. An archive crosses hosts, so it never names a
// command, a file or a config: only these flags, each value a plain word.
const FLAGS_WITH_VALUE = new Set(['--model', '-m', '--effort', '--permission-mode'])
const BARE_FLAGS = new Set([
  '--dangerously-skip-permissions',
  '--allow-dangerously-skip-permissions',
  '--dangerously-bypass-approvals-and-sandbox'
])
// A value never starts with '-': it would put a flag of its own in the value's place.
const PLAIN_VALUE = /^[A-Za-z0-9._:][A-Za-z0-9._:-]*$/
const PERMISSION_MODES = new Set(['default', 'acceptEdits', 'plan', 'bypassPermissions', 'dontAsk'])

/** The archived launch flags as a resume may use them; null when any token is not allowed. */
export function portableLaunchArgs(args: string | null | undefined): string | null {
  const tokens = (args ?? '').trim().split(/\s+/).filter(Boolean)
  const kept: string[] = []
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index]
    if (BARE_FLAGS.has(token)) {
      kept.push(token)
      continue
    }
    const value = tokens[index + 1]
    if (!FLAGS_WITH_VALUE.has(token) || !value || !PLAIN_VALUE.test(value)) {
      return null
    }
    if (token === '--permission-mode' && !PERMISSION_MODES.has(value)) {
      return null
    }
    kept.push(token, value)
    index += 1
  }
  return kept.length > 0 ? kept.join(' ') : null
}
