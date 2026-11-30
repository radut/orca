import { getProviderForPty } from '../../../../ipc/pty/provider/registry'
import type { OrchestrationDb } from '../../db/orchestration-db'
import { HostWakeFreeze } from './host-wake-freeze'

type WakeFreezeRuntime = {
  getOrchestrationDb(): OrchestrationDb
  resolveLeafForHandle(handle: string): { ptyId: string | null } | null
}

const freezes = new WeakMap<WakeFreezeRuntime, HostWakeFreeze>()

/** The runtime's wake freeze, made and started on first use. */
export function runtimeHostWakeFreeze(runtime: WakeFreezeRuntime): HostWakeFreeze {
  let freeze = freezes.get(runtime)
  if (!freeze) {
    freeze = new HostWakeFreeze({
      db: () => {
        try {
          return runtime.getOrchestrationDb()
        } catch {
          return null
        }
      },
      signalTerminal: async (handle, signal) => {
        const ptyId = runtime.resolveLeafForHandle(handle)?.ptyId
        if (!ptyId) {
          return false
        }
        await getProviderForPty(ptyId).sendSignal(ptyId, signal)
        return true
      }
    })
    freeze.start()
    freezes.set(runtime, freeze)
  }
  return freeze
}

/** The holds status reports, without making a freeze where none runs. */
export function runtimeWakeHolds(
  runtime: WakeFreezeRuntime
): { dispatchId: string; wokeAt: string }[] {
  return (
    freezes
      .get(runtime)
      ?.holds()
      .map((hold) => ({ dispatchId: hold.dispatchId, wokeAt: hold.wokeAt })) ?? []
  )
}
