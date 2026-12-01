import { describe, expect, it } from 'vitest'
import { CoordinatorTermQuorum } from './coordinator-term-quorum'

describe('coordinator term quorum', () => {
  it('fences only on a strict majority of the whole paired fleet, and flags a host that recants', () => {
    const quorum = new CoordinatorTermQuorum()
    quorum.setFleet(['a', 'b', 'c'])
    // One bad host while the others are unreachable (no answer) can't fence: the fleet is the denominator.
    expect(quorum.record('c', { kind: 'higher', term: 9 }).fence).toBeUndefined()
    // Hosts outside the fleet don't vote.
    expect(quorum.record('x', { kind: 'higher', term: 9 }).fence).toBeUndefined()
    expect(quorum.record('a', { kind: 'follows' }).fence).toBeUndefined()
    // A second host reporting a newer leader makes a majority of three.
    expect(quorum.record('b', { kind: 'higher', term: 7 }).fence).toEqual({
      higherTerm: 9,
      hostsReportingHigher: ['b', 'c'],
      fleet: 3
    })
    // Unreachable hosts keep their last answer until unpaired; forgetting one lowers neither side's count here.
    expect(quorum.forget('a')).toEqual({ recanted: [] })
    // Terms never go back: a host that reported higher and now follows is lying; the fence clears only when the
    // majority of the fleet no longer reports a higher term.
    expect(quorum.record('b', { kind: 'follows' })).toEqual({ cleared: true, recanted: ['b'] })
    expect(quorum.current()).toBeUndefined()
    // Unpairing a host drops its vote and shrinks the fleet.
    expect(quorum.setFleet(['c']).fence).toEqual({
      higherTerm: 9,
      hostsReportingHigher: ['c'],
      fleet: 1
    })
  })

  it('term-unaware hosts leave the denominator down to two; unreachable ones stay in it', () => {
    const quorum = new CoordinatorTermQuorum()
    quorum.setFleet(['a', 'b', 'p1', 'p2', 'p3'])
    quorum.markUnaware('p1')
    quorum.markUnaware('p2')
    quorum.markUnaware('p3')
    // One bad host among old pool members can't fence: the floor is two.
    expect(quorum.record('a', { kind: 'higher', term: 5 }).fence).toBeUndefined()
    // b unreachable still counts; once b reports higher too, two of two term-aware hosts fence.
    expect(quorum.record('b', { kind: 'higher', term: 5 }).fence).toEqual({
      higherTerm: 5,
      hostsReportingHigher: ['a', 'b'],
      fleet: 2
    })
    // A lone paired host decides alone.
    const single = new CoordinatorTermQuorum()
    single.setFleet(['only'])
    expect(single.record('only', { kind: 'higher', term: 3 }).fence?.fleet).toBe(1)
  })

  it('an empty fleet never fences', () => {
    const quorum = new CoordinatorTermQuorum()
    expect(quorum.record('only', { kind: 'higher', term: 3 }).fence).toBeUndefined()
  })
})
