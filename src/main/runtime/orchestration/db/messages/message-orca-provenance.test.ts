import { describe, expect, it } from 'vitest'
import { callerMailProvenance } from './message-orca-provenance'

const report = JSON.stringify({ kind: 'review_findings', v: 1, findingCount: 0 })

describe('mail an agent writes cannot pose as Orca’s', () => {
  it('takes the review-report mark off an agent’s look-alike, keeps Orca’s own', () => {
    expect(JSON.parse(callerMailProvenance({ from: 'agent', payload: report }) ?? '{}')).toEqual({
      v: 1,
      findingCount: 0
    })
    expect(
      callerMailProvenance({ from: 'review-bot', payload: report, orcaAuthored: 'review-report' })
    ).toBe(report)
  })

  it('still drops a bot request field from an imported report', () => {
    const payload = JSON.stringify({ kind: 'review_findings', botRequest: { id: 'x' } })
    expect(
      JSON.parse(
        callerMailProvenance({ from: 'host', payload, orcaAuthored: 'review-report' }) ?? '{}'
      )
    ).toEqual({ kind: 'review_findings' })
  })
})
