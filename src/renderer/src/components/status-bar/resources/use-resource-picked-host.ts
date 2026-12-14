import { useAppStore } from '@/store/index'
import {
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '../../../../../shared/execution-host/execution-host'
import { selectActiveUsageHostId } from '../host-usage/host-usage-active-host'
import { useWindowHostChoice } from '../host-picker/use-window-host-choice'
import type { ResourceHostGroup } from './workspace-attribution/resource-host-groups'

/** The host the Resources popover shows: the one last picked in this window while it still has a
 *  section, else the focused workspace's host, else this computer. */
export function useResourcePickedHost(groups: readonly ResourceHostGroup[]): {
  hostGroup: ResourceHostGroup | null
  selectedHostId: ExecutionHostId
  chooseHost: (hostId: ExecutionHostId) => void
  isLocal: boolean
} {
  const [choice, chooseHost] = useWindowHostChoice('orca.statusBar.resources.host')
  const focused = useAppStore(selectActiveUsageHostId)
  const has = (hostId: string | null): hostId is ExecutionHostId =>
    hostId !== null && groups.some((group) => group.hostId === hostId)
  const selectedHostId = has(choice) ? choice : has(focused) ? focused : LOCAL_EXECUTION_HOST_ID
  return {
    hostGroup: groups.find((group) => group.hostId === selectedHostId) ?? null,
    selectedHostId,
    chooseHost,
    isLocal: selectedHostId === LOCAL_EXECUTION_HOST_ID
  }
}
