import { describe, expect, it } from 'vitest'
import { readOrcaPromptOrigin, withOrcaPromptOrigin } from './orca-prompt-origin'

describe('Orca prompt origin line', () => {
  it('reads back what it wrote, even from a name with brackets and newlines', () => {
    const sent = withOrcaPromptOrigin('Triage new issues.\nThen report.', {
      kind: 'automation',
      name: 'Nightly ] [triage]\nrun'
    })
    expect(sent).toBe(
      '[Orca: from automation Nightly triage run]\nTriage new issues.\nThen report.'
    )
    expect(readOrcaPromptOrigin(sent)).toEqual({
      origin: { kind: 'automation', name: 'Nightly triage run' },
      rest: 'Triage new issues.\nThen report.'
    })
  })

  it('labels no prompt that only starts with the same words', () => {
    expect(readOrcaPromptOrigin('[Orca: from automation Nightly] is what I saw')).toBeNull()
    expect(readOrcaPromptOrigin('[Orca: from automation Nightly]')).toBeNull()
    expect(readOrcaPromptOrigin('[Orca: from automations]\nhi')).toBeNull()
  })

  it('leaves a slash command whole', () => {
    expect(withOrcaPromptOrigin('/review main', { kind: 'automation', name: 'Nightly' })).toBe(
      '/review main'
    )
  })
})
