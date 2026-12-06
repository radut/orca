import { useCallback, useEffect, useRef, useState } from 'react'
import { useAppStore } from '@/store'
import type { BootstrapPairingProbe } from '../../../../../shared/remote-runtime/pairing/bootstrap-pairing-probe'

const POLL_MS = 3_000

export type BootstrapWait =
  | { phase: 'idle' }
  | { phase: 'waiting'; probe: BootstrapPairingProbe | null }
  | { phase: 'pairing' }
  | { phase: 'paired'; environmentId: string; name: string }
  | { phase: 'failed'; message: string }

/**
 * After the install command is copied: asks the new coordinator every few seconds whether it offers
 * the link's pairing, and pairs as soon as it does. The link stays in a ref (never rendered).
 */
export function useCoordinatorBootstrapWait(onPaired: (environmentId: string) => void): {
  wait: BootstrapWait
  start: (link: string, name: string) => void
  stop: () => void
} {
  const [wait, setWait] = useState<BootstrapWait>({ phase: 'idle' })
  const run = useRef(0)
  const onPairedRef = useRef(onPaired)
  useEffect(() => {
    onPairedRef.current = onPaired
  }, [onPaired])

  const stop = useCallback(() => {
    run.current += 1
  }, [])
  useEffect(() => stop, [stop])

  const start = useCallback((link: string, name: string) => {
    const id = ++run.current
    const live = (): boolean => run.current === id
    setWait({ phase: 'waiting', probe: null })
    const api = window.api.runtimeEnvironments
    const tick = async (): Promise<void> => {
      if (!live()) {
        return
      }
      if (!api.probeBootstrapPairing) {
        setWait({ phase: 'failed', message: 'This client cannot pair by install link.' })
        return
      }
      const probe = await api.probeBootstrapPairing({ pairingCode: link }).catch(() => null)
      if (!live()) {
        return
      }
      if (probe?.state === 'invalid') {
        setWait({ phase: 'failed', message: invalidText(probe.reason) })
        return
      }
      if (probe?.state !== 'ready') {
        setWait({ phase: 'waiting', probe })
        setTimeout(() => void tick(), POLL_MS)
        return
      }
      setWait({ phase: 'pairing' })
      const result = await api.verifyAndAddFromPairingCode({ name, pairingCode: link })
      if (!live()) {
        return
      }
      if (!result.ok) {
        setWait({ phase: 'failed', message: result.message })
        return
      }
      useAppStore.getState().setRuntimeEnvironments(await api.list())
      void api.connect({ selector: result.environment.id }).catch(() => undefined)
      setWait({
        phase: 'paired',
        environmentId: result.environment.id,
        name: result.environment.name
      })
      onPairedRef.current(result.environment.id)
    }
    void tick()
  }, [])

  return { wait, start, stop }
}

function invalidText(
  reason: Extract<BootstrapPairingProbe, { state: 'invalid' }>['reason']
): string {
  switch (reason) {
    case 'expired':
      return 'The install link expired before the coordinator answered. Copy a new install command.'
    case 'proof-mismatch':
      return 'Something at that address answered without the install link’s secret. Nothing was paired; check the address.'
    default:
      return 'This is not an install link.'
  }
}
