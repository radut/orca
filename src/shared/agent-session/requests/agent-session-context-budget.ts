import { sliceTailAtCodeUnitLimit } from '../../text/surrogate-safe-text-slice'

export const MAX_CONTEXT_CHARS = 36_000

export function trimAgentSessionContext(value: string, source = 'terminal output'): string {
  if (value.length <= MAX_CONTEXT_CHARS) {
    return value
  }
  let omitted = value.length - MAX_CONTEXT_CHARS
  // The marker uses budget too, so its own digit count changes how much is dropped.
  for (;;) {
    const marker = `\n\n[Earlier ${source} omitted: ${omitted} characters]\n\n`
    const tail = sliceTailAtCodeUnitLimit(value, MAX_CONTEXT_CHARS - marker.length)
    const actual = value.length - tail.length
    if (actual === omitted) {
      return `${marker}${tail}`
    }
    omitted = actual
  }
}

const HANDOFF_FALLBACK_WINDOW_TOKENS = 128_000
const HANDOFF_MIN_TOKENS = 2_000
const HANDOFF_MAX_TOKENS = 16_000
export const HANDOFF_CHARS_PER_TOKEN = 4

/** A tenth of the target's window, so the new agent keeps room for its own work; unknown windows use 128k. */
export function handoffContextBudgetChars(windowTokens?: number): number {
  const window =
    windowTokens && Number.isFinite(windowTokens) && windowTokens > 0
      ? windowTokens
      : HANDOFF_FALLBACK_WINDOW_TOKENS
  const tokens = Math.min(HANDOFF_MAX_TOKENS, Math.max(HANDOFF_MIN_TOKENS, Math.floor(window / 10)))
  return tokens * HANDOFF_CHARS_PER_TOKEN
}
