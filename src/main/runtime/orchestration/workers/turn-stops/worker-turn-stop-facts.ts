import type { OrchestrationDb } from '../../db/orchestration-db'
import { usageLimitAccountFacts } from '../../worker-accounts/worker-account-report-facts'
import type { WorkerTurnStop } from './worker-turn-stop-report'
import type { UsageLimitFacts } from './chat-worker-usage-limit-read'

export type WorkerRequestError = {
  text: string
  detail?: string
  /** The shared failure kind, when the failure was typed. */
  kind?: string
  /** Minimum CLI release from `modelUnavailableUpdate`, when the error sentence already advises updating. */
  agentUpdate?: string
  /** Claude's gateway refused the model, so updating the CLI would not help. */
  gatewayModelRefusal?: true
  /** A usage limit's reset and, when Orca continues the worker by itself, when (epoch ms). */
  usageLimit?: UsageLimitFacts
  /** Orca automatically continued this worker once after the error; normal status notice, not an action alert. */
  autoContinued?: true
  /** Orca already used this Dispatch's one automatic continuation; this recurrence escalates for coordinator action. */
  autoContinueExhausted?: true
  /** A terminal's failure, held back like its other rests while it waits for mail; a chat's is not. */
  heldByWaits?: true
  /** What the coordinator's mail carries about the failed request. */
  facts: Record<string, unknown>
}

/** What a quiet-wait notice adds to a worker's turn stop. */
export type WorkerQuietWaitFacts = {
  /** A quiet-wait notice after a restart, whose chat shows no live wait: `idle` on the same turn end
   *  with no task running, or `unseen`, not shown since, so whether its task survived is unknown. */
  restartedWait?: 'idle' | 'unseen'
  /** A quiet-wait notice: when the worker last reported to its coordinator, by its wait's turn end;
   *  `unknown` when that could not be read. */
  lastReportAt?: number | 'unknown'
}

/** A stop report's payload: the request error's facts, else the stop reason, plus a usage-limited
 *  worker's account and the approval it stopped on. */
export function workerTurnStopPayload(
  db: OrchestrationDb,
  dispatchId: string,
  stop: Pick<WorkerTurnStop, 'from' | 'reason' | 'requestError' | 'approval' | 'closedBy'>
): Record<string, unknown> {
  return {
    dispatchId,
    handle: stop.from,
    ...(stop.requestError ? stop.requestError.facts : { stopReason: stop.reason }),
    ...usageLimitAccountFacts(db, dispatchId, stop.requestError?.kind),
    ...(stop.closedBy ? { closedBy: stop.closedBy } : {}),
    ...(stop.approval ? { approval: stop.approval } : {})
  }
}
