import { describe, expect, it } from 'vitest'
import { findingFingerprint } from './review-finding-fingerprint'
import { judgeFixRound } from './review-loop-guard'

const nullDeref = findingFingerprint({
  filePath: 'src/a.ts',
  title: 'Null deref at line 12',
  flaggedLines: ['  return user.name']
})
const leak = findingFingerprint({
  filePath: 'src/b.ts',
  title: 'Timer never cleared',
  flaggedLines: ['setInterval(tick, 10)']
})
const round = { addressed: [nullDeref, leak], treeBefore: 't1', headBefore: 'h1' }

describe('review loop guard', () => {
  it('trips when another reviewer words the same unfixed findings differently', () => {
    const again = [
      findingFingerprint({
        filePath: 'src/a.ts',
        title: 'NULL DEREF, at line 40!',
        flaggedLines: ['return   user.name', '']
      }),
      leak
    ]
    expect(judgeFixRound(round, { tree: 't2', head: 'h1', fingerprints: again })).toEqual({
      trip: true,
      reason: 'same_findings',
      remaining: [nullDeref, leak]
    })
  })

  it('trips when the fix round changed nothing', () => {
    expect(judgeFixRound(round, { tree: 't1', head: 'h1', fingerprints: [] }).trip).toBe(true)
  })

  it('lets the loop go on when the flagged lines changed', () => {
    const changed = findingFingerprint({
      filePath: 'src/a.ts',
      title: 'Null deref',
      flaggedLines: ['return user?.name']
    })
    expect(judgeFixRound(round, { tree: 't2', head: 'h2', fingerprints: [changed, leak] })).toEqual(
      {
        trip: false,
        fixed: [nullDeref],
        remaining: [leak]
      }
    )
  })
})
