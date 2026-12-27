import type { AppState } from '../../types'
import { omitRecordKeys } from '../worktrees/teardown/record-key-omission'
import { removeTabsAttention } from '../workspace-attention/subject-attention-transitions'

/** A closed tab's per-tab notification mute, dropped with it. */
export function withoutTabMutes(
  state: Pick<AppState, 'notificationsMutedByTabId'>,
  tabIds: Iterable<string>
): Pick<AppState, 'notificationsMutedByTabId'> {
  return { notificationsMutedByTabId: omitRecordKeys(state.notificationsMutedByTabId, tabIds) }
}

/** The attention and mute a tab leaves once its close settles. */
export function closedTabAttentionAndMute(
  state: AppState,
  tabId: string,
  paneTabIds: Iterable<string>
): Partial<AppState> {
  return { ...removeTabsAttention(state, [tabId], paneTabIds), ...withoutTabMutes(state, [tabId]) }
}
