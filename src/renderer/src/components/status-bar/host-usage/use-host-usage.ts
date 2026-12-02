import { useEffect, useState } from 'react'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { installWindowVisibilityInterval } from '@/lib/window-activity/window-visibility-interval'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { readHostUsage, type HostUsageReading } from './host-usage-reading'

const POLL_MS = 10_000
const STATUS_TIMEOUT_MS = 5_000

type HostUsageState = { key: string | null; reading: HostUsageReading | null }

function targetKey(target: RuntimeClientTarget): string {
  return target.kind === 'environment' ? `environment:${target.environmentId}` : 'local'
}

/** The host's reported capacity, re-read every 10 s while the window is visible; pass a memoized target. */
export function useHostUsage(target: RuntimeClientTarget | null): HostUsageReading | null {
  const key = target ? targetKey(target) : null
  const [state, setState] = useState<HostUsageState>({ key: null, reading: null })

  useEffect(() => {
    if (!target || key === null) {
      return
    }
    let cancelled = false
    let inFlight = false
    const read = (): void => {
      // Why: a slow host must not stack status reads.
      if (inFlight) {
        return
      }
      inFlight = true
      callRuntimeRpc<unknown>(target, 'status.get', undefined, {
        timeoutMs: STATUS_TIMEOUT_MS,
        background: true,
        suppressFeatureInteraction: true,
        reuseRecentCompatibilityFailure: true
      })
        .then(
          (status) => readHostUsage(status),
          // An unreachable host shows nothing rather than stale numbers.
          () => null
        )
        .then((reading) => {
          inFlight = false
          if (!cancelled) {
            setState({ key, reading })
          }
        })
    }
    const stop = installWindowVisibilityInterval({
      run: read,
      intervalMs: POLL_MS,
      jitterOnVisible: true,
      slowWhileUnfocused: true
    })
    return () => {
      cancelled = true
      stop()
    }
  }, [key, target])

  return state.key === key ? state.reading : null
}
