import { useCallback, useRef, useState } from 'react'

/** One fork or new chat at a time, and which response's fork is running. */
export function useMobileNativeChatForkGate() {
  // Reserved at the press, before any await, so a second press never starts a second fork.
  const inFlight = useRef(false)
  // The response whose fork is running: its button spins, every other one waits.
  const [pendingId, setPendingId] = useState<string | null>(null)
  const runLaunch = useCallback((messageId: string, task: () => Promise<void>) => {
    inFlight.current = true
    setPendingId(messageId)
    // A run reports its own failures; a throw past it must still release the gate.
    void Promise.resolve()
      .then(task)
      .catch(() => undefined)
      .finally(() => {
        inFlight.current = false
        setPendingId(null)
      })
  }, [])
  return { inFlight, pendingId, runLaunch }
}
