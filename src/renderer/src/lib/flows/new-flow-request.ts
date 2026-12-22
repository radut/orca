// The palette's "New flow" opens the Flows tab with its editor; the tab takes the request once.
let pending = false
const listeners = new Set<() => void>()

export function requestNewFlow(): void {
  pending = true
  for (const listener of listeners) {
    listener()
  }
}

export function takeNewFlowRequest(): boolean {
  const requested = pending
  pending = false
  return requested
}

export function subscribeNewFlowRequest(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
