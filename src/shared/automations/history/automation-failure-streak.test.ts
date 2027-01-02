import { describe, expect, it } from 'vitest'
import {
  automationFailureStreak,
  automationFailureStreakTurnsOff
} from './automation-failure-streak'
import type { AutomationRun } from './automation-run'

type Run = Parameters<typeof automationFailureStreak>[0][number]

let clock = 0
const run = (fields: Partial<AutomationRun> = {}): Run => ({
  status: 'dispatch_failed',
  trigger: 'scheduled',
  error: 'Claude stopped on an error before it finished this run.',
  createdAt: (clock += 1000),
  ...fields
})

describe('automationFailureStreak', () => {
  it('counts only failures of the automation itself, back to its last success', () => {
    clock = 0
    const runs = [
      run(),
      run({ status: 'completed', error: null }),
      run(),
      run({ usageLimited: true }),
      run({ errorCode: 'noDispatchHost', error: 'No Orca window was available.' }),
      run({ status: 'skipped_missed' }),
      run({ trigger: 'manual' }),
      run(),
      run({ error: 'last' })
    ]
    // Stored newest-last here; history order must not matter.
    expect(automationFailureStreak(runs.toReversed())).toEqual({
      failed: 3,
      lastError: 'last',
      spanMs: 6000
    })
  })

  it('stops at an unfinished run and at the last edit', () => {
    clock = 0
    const runs = [run(), run(), run({ status: 'dispatched' }), run(), run()]
    expect(automationFailureStreak(runs).failed).toBe(2)
    expect(automationFailureStreak(runs, runs[3].createdAt).failed).toBe(1)
  })

  it('turns off only after 5 failures spread over an hour', () => {
    const everyFiveMinutes = (count: number) =>
      Array.from({ length: count }, (_, index) => run({ createdAt: 1 + index * 5 * 60_000 }))
    // A 25-minute outage of a 5-minute schedule.
    expect(automationFailureStreakTurnsOff(automationFailureStreak(everyFiveMinutes(5)))).toBe(
      false
    )
    const hour = automationFailureStreak(everyFiveMinutes(13))
    expect(hour).toMatchObject({ failed: 13, spanMs: 60 * 60_000 })
    expect(automationFailureStreakTurnsOff(hour)).toBe(true)
    // Four hourly failures span 3 hours but are fewer than 5.
    const hourly = Array.from({ length: 4 }, (_, index) =>
      run({ createdAt: 1 + index * 3_600_000 })
    )
    expect(automationFailureStreakTurnsOff(automationFailureStreak(hourly))).toBe(false)
  })
})
