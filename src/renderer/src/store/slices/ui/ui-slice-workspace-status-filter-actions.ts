import type { AppStoreSet } from '../../types'
import type { UISlice } from './ui-slice-contract'
import { NO_WORKSPACE_ROW_FILTERS } from '../../../../../shared/workspace-view/workspace-row-filters'

/** The sidebar's hide-by-status filter: whether it is on and which statuses it hides. */
export function createWorkspaceStatusFilterActions(set: AppStoreSet): Partial<UISlice> {
  return {
    hideWorkspacesByStatus: false,
    setHideWorkspacesByStatus: (v) => set({ hideWorkspacesByStatus: v }),
    hiddenWorkspaceStatusIds: NO_WORKSPACE_ROW_FILTERS.hiddenWorkspaceStatusIds,
    setHiddenWorkspaceStatusIds: (ids) => set({ hiddenWorkspaceStatusIds: ids })
  }
}
