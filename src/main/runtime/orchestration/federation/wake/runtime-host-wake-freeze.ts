import { getProviderForPty } from '../../../../ipc/pty/provider/registry'
import type { OrchestrationDb } from '../../db/orchestration-db'
import { HostWakeFreeze } from './host-wake-freeze'
import { listWakeHoldsForHome } from '../../db/federation/wake-hold-store'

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

/** The holds status reports to one home: only work in Runs it coordinates here, none to anyone else. */
export function runtimeWakeHolds(
  runtime: WakeFreezeRuntime,
  callerFingerprint: string | undefined
): { dispatchId: string; wokeAt: string }[] {
  const freeze = freezes.get(runtime)
  if (!freeze || !callerFingerprint) {
    return []
  }
  freeze.holds()
  return listWakeHoldsForHome(runtime.getOrchestrationDb(), callerFingerprint).map((hold) => ({
    dispatchId: hold.dispatchId,
    wokeAt: hold.wokeAt
  }))
}
