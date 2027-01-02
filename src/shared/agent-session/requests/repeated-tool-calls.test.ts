import { describe, expect, it } from 'vitest'
import {
  isPollingToolName,
  observeRepeatedToolCall,
  type RepeatedToolCallLane,
  type RepeatedToolCallSighting
} from './repeated-tool-calls'

function run(sightings: readonly Omit<RepeatedToolCallSighting, 'polling'>[], name = 'Bash') {
  let lane: RepeatedToolCallLane | undefined
  const alerts: number[] = []
  sightings.forEach((seen, index) => {
    const next = observeRepeatedToolCall(lane, { ...seen, polling: isPollingToolName(name) })
    lane = next.lane
    if (next.alert) {
      alerts.push(index + 1)
    }
  })
  return alerts
}

const calls = (count: number, from = 0, call = 'same', turn = 't1') =>
  Array.from({ length: count }, (_, i) => ({ item: `row-${from + i}`, turn, call }))

describe('repeated tool call streaks', () => {
  it('alerts once at the 20th identical call, and a different call, a new turn or polling resets', () => {
    expect(run(calls(25))).toEqual([20])
    expect(run([...calls(19), ...calls(1, 19, 'other'), ...calls(19, 20)])).toEqual([])
    expect(run([...calls(19), ...calls(19, 19, 'same', 't2')])).toEqual([])
    expect(run(calls(25), 'BashOutput')).toEqual([])
    // A revision of the same row, as when its output arrives, is not another call.
    expect(run(calls(19).flatMap((seen) => [seen, { ...seen, output: 'o' }]))).toEqual([])
  })
})
