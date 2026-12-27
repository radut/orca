import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PersistedUIState } from '../../../../shared/orca-profiles/persisted-ui-state-types'
import { ActivityMarkRegistry } from './activity-mark-registry'
import { endSnoozesOnReply } from './snooze-reveal'

type Status = { paneKey: string; state: string; stateStartedAt: number; sessionBoundary?: boolean }

afterEach(() => {
  vi.useRealTimers()
})

describe('endSnoozesOnReply', () => {
  it('keeps a snooze until a turn end or question that started after it', () => {
    vi.useFakeTimers({ now: 1_000 })
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the registry reads only the mark fields.
    let ui = {} as PersistedUIState
    const registry = new ActivityMarkRegistry({
      getUI: () => ui,
      updateUI: (updates) => {
        ui = { ...ui, ...updates }
      }
    })
    let notify = (_paneKey: string): void => {}
    let status: Status = { paneKey: 'p', state: 'done', stateStartedAt: 900 }
    endSnoozesOnReply(
      registry,
      (listener) => {
        notify = listener
        return () => {}
      },
      () => [status]
    )
    // A device clock ahead of the host's never sets the snooze past the host's now.
    registry.apply({ snoozedAtByPaneKey: { p: 5_000 } })
    expect(registry.marks().snoozedAtByPaneKey).toEqual({ p: 1_000 })

    const replies: [Status, boolean][] = [
      [{ paneKey: 'p', state: 'done', stateStartedAt: 900 }, true],
      [{ paneKey: 'p', state: 'working', stateStartedAt: 1_100 }, true],
      [{ paneKey: 'p', state: 'done', stateStartedAt: 1_200, sessionBoundary: true }, true],
      [{ paneKey: 'q', state: 'done', stateStartedAt: 1_300 }, true],
      [{ paneKey: 'p', state: 'waiting', stateStartedAt: 1_400 }, false]
    ]
    for (const [next, stillSnoozed] of replies) {
      status = next
      notify('p')
      expect(registry.marks().snoozedAtByPaneKey.p !== undefined).toBe(stillSnoozed)
    }
  })
})
