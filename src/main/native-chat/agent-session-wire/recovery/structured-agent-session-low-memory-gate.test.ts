import { describe, expect, it } from 'vitest'
import {
  createLowMemoryGate,
  LOW_MEMORY_RECOVERED_MS
} from './structured-agent-session-low-memory-gate'

const MIB = 1024 * 1024

function gate(limitMib: number, source: 'proc-meminfo' | 'free-memory' = 'proc-meminfo') {
  let now = 1_000_000
  let availableMib = 4096
  const g = createLowMemoryGate({
    limitMib: () => limitMib,
    now: () => now,
    platform: 'linux',
    read: async () => ({ availableMemory: availableMib * MIB, availableMemorySource: source })
  })
  return {
    g,
    at: async (ms: number, mib: number) => {
      now += ms
      availableMib = mib
      await g.sample()
    }
  }
}

describe('low memory gate', () => {
  it('holds while low and releases only after memory stays recovered', async () => {
    const { g, at } = gate(1024)
    await at(0, 512)
    expect([g.holdsNewWork(), g.releasesHeld()]).toEqual([true, false])
    await at(10_000, 2048)
    expect([g.holdsNewWork(), g.releasesHeld()]).toEqual([false, false])
    // A dip before the recovered stretch ends starts it over: no flapping.
    await at(LOW_MEMORY_RECOVERED_MS - 20_000, 900)
    await at(10_000, 2048)
    await at(LOW_MEMORY_RECOVERED_MS - 10_000, 2048)
    expect(g.releasesHeld()).toBe(false)
    await at(10_000, 2048)
    expect(g.releasesHeld()).toBe(true)
  })

  it('never holds when off or when only free memory can be read, and lets go when blind', async () => {
    const off = gate(0)
    await off.at(0, 100)
    expect([off.g.holdsNewWork(), off.g.releasesHeld()]).toEqual([false, true])
    // An unusable reading neither holds nor releases at once; only a long blind spell lets go.
    const unreliable = gate(1024, 'free-memory')
    await unreliable.at(0, 100)
    expect([unreliable.g.holdsNewWork(), unreliable.g.releasesHeld()]).toEqual([false, false])
    await unreliable.at(10 * 60_000, 100)
    expect(unreliable.g.releasesHeld()).toBe(true)
  })
})
