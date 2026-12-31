import { describe, expect, it } from 'vitest'
import {
  StructuredAgentSessionResurrection,
  type StructuredAgentSessionResurrectionTry
} from './structured-agent-session-resurrection'

function rig() {
  let now = 0
  const timers: { at: number; run: () => void; cancelled: boolean }[] = []
  const starts: { settle: (result: StructuredAgentSessionResurrectionTry) => void }[] = []
  let running = 0
  let maxRunning = 0
  const resurrection = new StructuredAgentSessionResurrection({
    enabled: () => true,
    open: () => true,
    now: () => now,
    publish: () => {},
    tryOnce: () =>
      new Promise((resolve) => {
        running += 1
        maxRunning = Math.max(maxRunning, running)
        starts.push({
          settle: (result) => {
            running -= 1
            resolve(result)
          }
        })
      }),
    setTimer: (run, ms) => {
      const timer = { at: now + ms, run, cancelled: false }
      timers.push(timer)
      return () => {
        timer.cancelled = true
      }
    }
  })
  const advanceTo = (at: number): void => {
    now = at
    for (const timer of timers.splice(0)) {
      if (timer.cancelled) {
        continue
      }
      if (timer.at <= at) {
        timer.run()
      } else {
        timers.push(timer)
      }
    }
  }
  return {
    resurrection,
    starts,
    advanceTo,
    maxRunning: () => maxRunning,
    down: (failedAt: number) =>
      resurrection.observe('chat', {
        down: { reason: 'startFailed', automatic: true, failedAt },
        alive: false
      })
  }
}

const settled = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('StructuredAgentSessionResurrection', () => {
  it('tries after 10 s, 1 min, 5 min, then every 30 min, one start at a time', async () => {
    const { resurrection, starts, advanceTo, maxRunning, down } = rig()
    expect(down(0)?.nextTryAt).toBe(10_000)
    const tryAt: number[] = []
    let at = 0
    for (const step of [10_000, 60_000, 300_000, 1_800_000, 1_800_000]) {
      at += step
      advanceTo(at - 1)
      expect(starts).toHaveLength(tryAt.length)
      advanceTo(at)
      expect(starts).toHaveLength(tryAt.length + 1)
      tryAt.push(at)
      // A person's tap while the try runs joins it instead of starting another provider.
      const joined = resurrection.resurrectNow('chat')
      expect(starts).toHaveLength(tryAt.length)
      starts.at(-1)!.settle({ ok: false })
      expect((await joined).ok).toBe(false)
      await settled()
      // The failed try wrote a newer failure; the same chat keeps its backoff.
      down(at)
    }
    expect(maxRunning()).toBe(1)
    expect(resurrection.read('chat')?.lastTryFailed).toBe(true)
  })

  it('stays answered after a try succeeded, even once the resumed agent idles out', async () => {
    const { resurrection, starts, advanceTo, down } = rig()
    down(5)
    advanceTo(10_000)
    starts[0]!.settle({ ok: true })
    await settled()
    expect(resurrection.read('chat')).toBeUndefined()
    expect(down(5)).toBeUndefined()
    advanceTo(10_000_000)
    expect(starts).toHaveLength(1)
  })
})
