import { describe, expect, it } from 'vitest'
import { CoordinatorTermQuorum } from './coordinator-term-quorum'

describe('coordinator term quorum', () => {
  it('fences only on a strict majority of term-aware hosts, and flags a host that recants', () => {
    const quorum = new CoordinatorTermQuorum()
    expect(quorum.record('a', { kind: 'follows' }).fence).toBeUndefined()
    expect(quorum.record('b', { kind: 'follows' }).fence).toBeUndefined()
    // One bad host among three can't fence.
    expect(quorum.record('c', { kind: 'higher', term: 9 }).fence).toBeUndefined()
    expect(quorum.current()).toBeUndefined()
    // A second host reporting a newer leader makes a majority.
    expect(quorum.record('b', { kind: 'higher', term: 7 }).fence).toEqual({
      higherTerm: 9,
      hostsReportingHigher: ['b', 'c'],
      voters: 3
    })
    // Hosts that can't vote don't count either way.
    expect(quorum.forget('a')).toEqual({ recanted: [] })
    expect(quorum.current()?.voters).toBe(2)
    expect(quorum.record('a', { kind: 'follows' })).toEqual({ recanted: [] })
    // Terms never go back: a host that reported higher and now follows is lying; the fence clears only when the
    // majority no longer reports a higher term.
    expect(quorum.record('b', { kind: 'follows' })).toEqual({ cleared: true, recanted: ['b'] })
    expect(quorum.current()).toBeUndefined()
  })

  it('a single host decides alone, and an empty fleet never fences', () => {
    const quorum = new CoordinatorTermQuorum()
    expect(quorum.forget('x').fence).toBeUndefined()
    expect(quorum.record('only', { kind: 'higher', term: 3 }).fence?.higherTerm).toBe(3)
  })
})
