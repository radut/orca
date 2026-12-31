import { describe, expect, it } from 'vitest'
import { resolveDefaultTuiAgent } from './default-agent-settings'

describe('resolveDefaultTuiAgent', () => {
  it('prefers the explicit pick, then the project default, then the global default', () => {
    const global = { defaultTuiAgent: 'gemini' as const }
    expect(resolveDefaultTuiAgent('codex', { defaultTuiAgent: 'claude' }, global)).toBe('codex')
    expect(resolveDefaultTuiAgent(undefined, { defaultTuiAgent: 'claude' }, global)).toBe('claude')
    expect(resolveDefaultTuiAgent(undefined, { defaultTuiAgent: 'blank' }, global)).toBe('blank')
    expect(resolveDefaultTuiAgent(undefined, {}, global)).toBe('gemini')
    expect(resolveDefaultTuiAgent(undefined, null, global)).toBe('gemini')
    // A project default this build doesn't know falls through instead of masking the global one.
    expect(
      resolveDefaultTuiAgent(undefined, { defaultTuiAgent: 'nope' }, { defaultTuiAgent: null })
    ).toBe(null)
  })
})
