import { describe, expect, it } from 'vitest'
import { newDiskFillVolume, recordDiskFillSample } from './disk-fill-decision'

const GB = 1024 ** 3

describe('recordDiskFillSample', () => {
  it('alerts once per fill, escalates once at the floor, and re-arms after space recovers', () => {
    const volume = newDiskFillVolume()
    const reasons = (frees: number[], start: number) =>
      frees.map((free, i) => recordDiskFillSample(volume, free * GB, start + i * 30_000)?.reason)

    // 15 GB per 30 s: one drop alert, then one low alert, never a repeat while it stays full.
    expect(reasons([100, 85, 70, 55, 40, 25, 10, 1, 1, 0.5], 0)).toEqual([
      undefined,
      undefined,
      'drop',
      undefined,
      undefined,
      undefined,
      undefined,
      'low',
      undefined,
      undefined
    ])
    // Freed space only re-arms once the drop has left the five-minute window.
    expect(reasons([60], 300_000)).toEqual([undefined])
    expect(reasons([60, 1], 900_000)).toEqual([undefined, 'low'])
  })
})
