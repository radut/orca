import { WakeAnswerParams } from '../../../../../../shared/rpc-contract/orchestration/orchestration-federation-lease-params'
import { runtimeHostWakeFreeze } from '../../../../orchestration/federation/wake/runtime-host-wake-freeze'
import { OrchestrationError } from '../../../../orchestration/orchestration-error'
import { defineOrchestrationMethod } from '../access/orchestration-method-access'
import { stopWorkerAndHelpers } from '../worker/worker-stop'

export const ORCHESTRATION_WAKE_ANSWER_METHODS = [
  // The home's answer for work this host froze after waking: go releases it, superseded stops it here.
  defineOrchestrationMethod({
    name: 'orchestration.wakeAnswer',
    access: { kind: 'writes', targets: { dispatch: 'dispatch' } },
    permission: 'workspace',
    params: WakeAnswerParams,
    handler: async (params, { runtime, orchestrationCaller, orchestrationMutation }) => {
      // Only the home whose Run owns it may release it; the access rule already scopes a peer to its Run.
      if (orchestrationCaller?.kind !== 'peer') {
        throw new OrchestrationError(
          'forbidden',
          'Only the Orca that coordinates this work may answer for it after a wake. No effects were applied.'
        )
      }
      const freeze = runtimeHostWakeFreeze(runtime)
      const result = await freeze.answer(
        params.dispatch,
        params.generation,
        params.verdict,
        params.wokeAt
      )
      if (result.status !== 'kept_frozen') {
        return result
      }
      // Stopped here, not left for a stop that may never come; a later stop from the home is a no-op.
      const stop = await stopWorkerAndHelpers(runtime, params.dispatch, orchestrationMutation)
      const confirmed =
        stop.state === 'stopped' && stop.processAction !== 'unknown' && !stop.helperStopError
      if (!confirmed) {
        // Still frozen and still held: the same answer retries the stop.
        return { status: 'stop_unconfirmed' as const, stop }
      }
      await freeze.releaseStopped(params.dispatch)
      return { status: 'stopped' as const }
    }
  })
]
