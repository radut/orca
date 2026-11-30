import { noteRoomFreed } from './host-placement-wait'
import type { PlacementCandidate } from '../../../../shared/orchestration/hosts/host-placement'

// Starts placed but not yet recorded on their host; counted as load so two concurrent selector
// starts never both take a host's last place. Dropped once the start settled either way.
const inFlight = new Map<string, number>()
let placing: Promise<unknown> = Promise.resolve()

export const NO_HOLD = (): void => undefined

/** Holds a place on the host until the returned release runs (once). */
export function holdHost(environmentId: string): () => void {
  inFlight.set(environmentId, (inFlight.get(environmentId) ?? 0) + 1)
  let released = false
  return () => {
    if (released) {
      return
    }
    released = true
    noteRoomFreed()
    const left = (inFlight.get(environmentId) ?? 1) - 1
    if (left > 0) {
      inFlight.set(environmentId, left)
    } else {
      inFlight.delete(environmentId)
    }
  }
}

/** Starts in flight to this host now. */
export function heldPlaces(environmentId: string): number {
  return inFlight.get(environmentId) ?? 0
}

/** The hosts with the starts still in flight to them counted as their load. */
export function withInFlight(hosts: readonly PlacementCandidate[]): PlacementCandidate[] {
  return hosts.map((host) => ({
    ...host,
    load: host.load + (inFlight.get(host.environmentId) ?? 0)
  }))
}

/** One placement decides at a time, so each sees the holds of those before it. */
export function serializedPlacement<T>(step: () => Promise<T>): Promise<T> {
  const next = placing.then(step, step)
  placing = next.catch(() => undefined)
  return next
}
