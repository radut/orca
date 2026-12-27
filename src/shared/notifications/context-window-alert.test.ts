import { describe, expect, it } from 'vitest'
import { ContextWindowAlertArming } from './context-window-alert'

describe('ContextWindowAlertArming', () => {
  it('alerts once per crossing and re-arms only after a reading below the threshold', () => {
    const arming = new ContextWindowAlertArming()
    const readings = [40, 80, 85, 99, 79, 79, 82, 90]
    expect(readings.map((percentage) => arming.observe('a', percentage, 80))).toEqual([
      false,
      true,
      false,
      false,
      false,
      false,
      true,
      false
    ])
    expect(arming.observe('b', 95, 80)).toBe(true)
  })
})
