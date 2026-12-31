import type { AgentLaunchModeReceipt } from '#shared/agent-launch/contracts/agent-launch-intent'
import type { OrchestrationDb } from '../../db/orchestration-db'
import { workerStartedWithNoPush } from '#shared/orchestration/workers/worker-settings'
import { workerStartOptions } from './worker-launch-observation'

/** Every push URL is rewritten to this transport, which is refused, so a push fails before it connects. */
export const WORKER_NO_PUSH_TRANSPORT = 'orca-no-push'

const NO_PUSH_GIT_CONFIG = [
  `'url.${WORKER_NO_PUSH_TRANSPORT}::.pushInsteadOf='`,
  `'protocol.${WORKER_NO_PUSH_TRANSPORT}.allow=never'`
]

/** `git -c` for the worker's whole process tree. GIT_CONFIG_PARAMETERS, not GIT_CONFIG_KEY_n: agents
 *  scrub env names with KEY, which leaves a dangling GIT_CONFIG_COUNT that breaks every git command. */
export function workerNoPushGitEnv(
  base: Readonly<Record<string, string | undefined>>
): Record<string, string> {
  const inherited = base.GIT_CONFIG_PARAMETERS?.trim()
  return {
    GIT_CONFIG_PARAMETERS: [...(inherited ? [inherited] : []), ...NO_PUSH_GIT_CONFIG].join(' ')
  }
}

/** A chat's tools inherit no per-worker env that survives a restart, so a no-push worker is a terminal agent. */
export function noPushWorkerMode(
  mode: AgentLaunchModeReceipt,
  noPush: boolean | undefined
): AgentLaunchModeReceipt {
  return noPush && mode.mode === 'structured'
    ? {
        ...mode,
        mode: 'terminal',
        reason: 'requested',
        detail: 'Started a terminal agent worker: --no-push guards terminal agents, not chats.'
      }
    : mode
}

export function startedWithNoPush(
  db: Pick<OrchestrationDb, 'workerDispatches'>,
  dispatchId: string
): boolean {
  const raw = db.workerDispatches.getWorkerDispatch(dispatchId)?.start_options
  return raw ? workerStartedWithNoPush(workerStartOptions(raw)) : false
}
