/** A worker's push that the forge took, as the relay saw it: the strongest "workspace advanced" signal. */
export type RelayPush = {
  forge: string
  /** owner/repo (GitLab: group/subgroup/repo), without .git. */
  repo: string
  branch: string
  /** The commit the branch points at on the forge now. */
  head: string
  /** The Dispatch the pushing launch works for; null when it was started without one. */
  dispatchId: string | null
}

type RelayPushListener = (push: RelayPush) => void

const listeners = new Set<RelayPushListener>()

/** Called after every push the forge accepted; returns the unsubscribe. A throwing listener never
 *  affects the push or the other listeners. */
export function onRelayPush(listener: RelayPushListener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function emitRelayPush(push: RelayPush): void {
  for (const listener of listeners) {
    try {
      listener(push)
    } catch {
      console.warn('[model-relay] a push listener failed')
    }
  }
}
