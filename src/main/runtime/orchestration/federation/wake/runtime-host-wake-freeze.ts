import { getProviderForPty } from '../../../../ipc/pty/provider/registry'
import type { OrcaRuntimeService } from '../../../orca-runtime'
import {
  isHelperStopDone,
  type WorkerStopReceipt
} from '../../../../../shared/orchestration/workers/orchestration-worker-stop-receipt'
import { HostWakeFreeze } from './host-wake-freeze'
import { listWakeHoldsForHome } from '../../db/federation/wake-hold-store'

type WakeFreezeRuntime = OrcaRuntimeService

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
      resolvePty: (handle) => runtime.resolveLeafForHandle(handle)?.ptyId ?? null,
      signalPty: async (ptyId, signal) => {
        await getProviderForPty(ptyId).sendSignal(ptyId, signal)
      },
      terminatePty: async (ptyId) => {
        const provider = getProviderForPty(ptyId)
        if ((await provider.probePtyLiveness?.(ptyId)) === false) {
          return true
        }
        // Immediate: every process group is killed outright, which needs no resume first.
        await provider.shutdown(ptyId, { immediate: true })
        // Gone only when the provider says so; an unknown answer is tried again.
        return (await provider.probePtyLiveness?.(ptyId)) === false
      },
      stopSuperseded: async (dispatchId) => {
        const { stopWorkerAndHelpers } =
          await import('../../../rpc/methods/orchestration/worker/worker-stop')
        // SAFETY of the widening: only the full runtime ever starts a freeze (orca-runtime's liveness hook).
        const stop = await stopWorkerAndHelpers(
          runtime as OrcaRuntimeService,
          dispatchId,
          undefined
        )
        return isConfirmedStop(stop)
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

/** Stopped, its process exit proven, and every helper stopped, finished or kept open by the user. */
function isConfirmedStop(stop: WorkerStopReceipt): boolean {
  return (
    stop.state === 'stopped' &&
    stop.processAction !== 'unknown' &&
    !stop.helperStopError &&
    (stop.helpers ?? []).every(isHelperStopDone)
  )
}
