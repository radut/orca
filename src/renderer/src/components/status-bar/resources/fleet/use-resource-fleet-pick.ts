import { useMemo } from 'react'
import type { ResourceHostGroup } from '../workspace-attribution/resource-host-groups'
import { useResourcePickedHost } from '../use-resource-picked-host'
import { resourceFleetPicks } from './resource-fleet-picks'
import { useResourceFleets } from './use-resource-fleets'

/** The popover's fleets (read while open), their pickable hosts, and the host picked among them. */
export function useResourceFleetPick(open: boolean, hostGroups: readonly ResourceHostGroup[]) {
  const fleets = useResourceFleets(open)
  const picks = useMemo(() => resourceFleetPicks(fleets), [fleets])
  return { fleets, picks, ...useResourcePickedHost(hostGroups, fleets, picks) }
}
