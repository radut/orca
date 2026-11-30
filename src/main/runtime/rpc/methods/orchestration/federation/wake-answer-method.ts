import { WakeAnswerParams } from '../../../../../../shared/rpc-contract/orchestration/orchestration-federation-lease-params'
import { runtimeHostWakeFreeze } from '../../../../orchestration/federation/wake/runtime-host-wake-freeze'
import { defineOrchestrationMethod } from '../access/orchestration-method-access'

export const ORCHESTRATION_WAKE_ANSWER_METHODS = [
  // The home's answer for work this host froze after waking: go releases it, superseded keeps it frozen.
  defineOrchestrationMethod({
    name: 'orchestration.wakeAnswer',
    access: { kind: 'writes', targets: { dispatch: 'dispatch' } },
    permission: 'workspace',
    params: WakeAnswerParams,
    handler: (params, { runtime }) =>
      runtimeHostWakeFreeze(runtime).answer(params.dispatch, params.generation, params.verdict)
  })
]
