import { getAppEnvironment } from '../../../../shared/app-lifecycle/app-environment'
import type { z } from 'zod'
import type { WorkerAccountSwitchParams } from '../../../../shared/orchestration/worker-accounts/worker-account-grant'
import type { OrchestrationDb } from '../db/orchestration-db'
import { OrchestrationError } from '../orchestration-error'
import { putWorkerAccountGrant } from './worker-account-grant-store'

type SwitchRuntime = {
  getOrchestrationDb: () => OrchestrationDb
  resumeWorkerOnSwitchedAccount: (dispatchId: string) => Promise<boolean>
}

/**
 * On the worker host: the coordinator that runs `dispatchId` here gave it another account. The new
 * login is put, the Dispatch records it, and its conversation resumes on it; the old grant stays
 * until the sweep finds no Dispatch on it.
 */
export async function switchWorkerAccount(
  runtime: SwitchRuntime,
  params: z.infer<typeof WorkerAccountSwitchParams>,
  peerRun: { run_id: string; peer_fingerprint: string }
): Promise<{ switched: boolean }> {
  const db = runtime.getOrchestrationDb()
  if (db.getDispatchContextById(params.dispatchId)?.run_id !== peerRun.run_id) {
    throw new OrchestrationError(
      'invalid_argument',
      `No worker ${params.dispatchId} of this Run here. No effects were applied.`,
      { effectsApplied: false }
    )
  }
  const { grant } = params
  await putWorkerAccountGrant(
    getAppEnvironment().getPath('userData'),
    grant,
    peerRun.peer_fingerprint
  )
  const ref = { grantId: grant.grantId, agent: grant.agent, accountId: grant.accountId }
  db.db
    .prepare(
      `UPDATE worker_dispatches SET start_options = json_set(start_options, '$.account', json(?))
       WHERE dispatch_id = ? AND json_valid(start_options)`
    )
    .run(JSON.stringify(ref), params.dispatchId)
  return { switched: await runtime.resumeWorkerOnSwitchedAccount(params.dispatchId) }
}
