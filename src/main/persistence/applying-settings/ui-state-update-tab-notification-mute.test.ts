import { expect, it } from 'vitest'
import { getDefaultPersistedState } from '../../../shared/orca-profiles/constants'
import { updatePersistedUI } from './ui-state-update'

it('keeps per-tab notification mutes across unrelated UI writes', () => {
  const state = getDefaultPersistedState('/profile')
  const update = (updates: Partial<typeof state.ui>) =>
    updatePersistedUI(
      {
        state,
        removeRetainedBlob: () => {},
        setActiveView: () => false,
        getUI: () => state.ui,
        scheduleSave: () => {},
        notifyUIChanged: () => {}
      },
      updates
    )
  update({ notificationsMutedByTabId: { 'tab-1': true } })
  expect(state.ui.notificationsMutedByTabId).toEqual({ 'tab-1': true })
  update({ sidebarWidth: 300 })
  expect(state.ui.notificationsMutedByTabId).toEqual({ 'tab-1': true })
})
