import {
  CrewSubscribeParams,
  WorkerApprovalsSubscribeParams,
  WorkerApprovalsUnsubscribeParams
} from '../../../../../shared/orchestration/orchestration-crew'
import { subscribeCrew } from '../../../orchestration/crew/crew-stream'
import {
  getOrchestrationCrewSnapshot,
  subscribeOrchestrationWorkerApprovals,
  watchOrchestrationCrew
} from '../../../orchestration/crew/runtime-crew-read-model'
import { streamUntilClosed } from './orchestration-stream-until-closed'
import {
  defineOrchestrationMethod,
  defineOrchestrationStreamingMethod
} from './access/orchestration-method-access'

export const ORCHESTRATION_CREW_METHODS = [
  defineOrchestrationStreamingMethod({
    name: 'orchestration.crewSubscribe',
    access: { kind: 'localOnly', targets: { party: 'party' } },
    permission: 'workspace',
    params: CrewSubscribeParams,
    handler: ({ party, view, deltas }, context, emit) =>
      streamUntilClosed(
        'crew',
        context,
        () => emit({ type: 'end' }),
        () =>
          subscribeCrew(
            () => getOrchestrationCrewSnapshot(context.runtime, party),
            watchOrchestrationCrew(context.runtime, party),
            emit,
            view,
            deltas
          )
      )
  }),
  defineOrchestrationStreamingMethod({
    name: 'orchestration.workerApprovalsSubscribe',
    access: { kind: 'localOnly', targets: { party: 'party' } },
    permission: 'workspace',
    params: WorkerApprovalsSubscribeParams,
    handler: ({ party }, context, emit) =>
      streamUntilClosed(
        'worker-approvals',
        context,
        () => emit({ type: 'end' }),
        () => subscribeOrchestrationWorkerApprovals(context.runtime, party, emit)
      )
  }),
  defineOrchestrationMethod({
    name: 'orchestration.workerApprovalsUnsubscribe',
    access: { kind: 'localOnly', targets: {} },
    permission: 'workspace',
    params: WorkerApprovalsUnsubscribeParams,
    handler: ({ subscriptionId }, { runtime, connectionId }) => {
      runtime.releaseSubscriptionByRequest(connectionId, subscriptionId)
      return { unsubscribed: true }
    }
  })
]
