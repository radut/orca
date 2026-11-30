import { defineOrchestrationMethod } from '../access/orchestration-method-access'
import { OrchestrationError } from '../../../../orchestration/orchestration-error'
import { AccountGrantPutParams } from '../../../../../../shared/orchestration/worker-accounts/worker-account-grant'
import { getAppEnvironment } from '../../../../../../shared/app-lifecycle/app-environment'
import { putWorkerAccountGrant } from '../../../../orchestration/worker-accounts/worker-account-grant-store'

export const ORCHESTRATION_PEER_ACCOUNT_GRANT_METHODS = [
  defineOrchestrationMethod({
    name: 'orchestration.accountGrantPut',
    access: { kind: 'writes', targets: {} },
    permission: 'workspace',
    params: AccountGrantPutParams,
    /** The paired Orca coordinating a Run puts the login a worker it starts here runs on. */
    handler: async (params, { orchestrationCaller }) => {
      if (orchestrationCaller?.kind !== 'peer') {
        throw new OrchestrationError(
          'forbidden',
          'Only the paired Orca that coordinates a Run hands its workers a login. No effects were applied.',
          { effectsApplied: false }
        )
      }
      // The answer names the grant only; the login never comes back.
      return putWorkerAccountGrant(
        getAppEnvironment().getPath('userData'),
        params,
        orchestrationCaller.peerRun.peer_fingerprint
      )
    }
  })
]
