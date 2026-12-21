import { describe, expect, it } from 'vitest'
import { nextNeedsYou } from './needs-you-queue'

const waiting = [
  { key: 'ci-pool/item:7', since: 300 },
  { key: 'build-box-1/agent:tab-a:leaf-1', since: 100 },
  { key: 'acme-web/access:req-2', since: 200 }
]

describe('nextNeedsYou', () => {
  it('starts at the oldest and walks by age, wrapping back to the oldest', () => {
    const first = nextNeedsYou(waiting, null)
    const second = nextNeedsYou(waiting, first!.key)
    const third = nextNeedsYou(waiting, second!.key)
    const wrapped = nextNeedsYou(waiting, third!.key)
    expect([first, second, third, wrapped].map((entry) => entry?.key)).toEqual([
      'build-box-1/agent:tab-a:leaf-1',
      'acme-web/access:req-2',
      'ci-pool/item:7',
      'build-box-1/agent:tab-a:leaf-1'
    ])
  })

  it('goes back to the oldest once the current one stopped waiting, and is null when nothing waits', () => {
    expect(nextNeedsYou(waiting, 'acme-web/agent:gone')?.key).toBe('build-box-1/agent:tab-a:leaf-1')
    expect(nextNeedsYou([], 'acme-web/access:req-2')).toBeNull()
  })
})
