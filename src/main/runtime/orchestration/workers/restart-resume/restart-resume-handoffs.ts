// Held work whose owner changes hands: a pane waits for its home's go, a resting worker moves accounts.

import type { WorkerAccountGrantRefValue } from '../../../../../shared/orchestration/worker-accounts/worker-account-grant'
import { readWorkerPresence } from '../../db/worker-presence/worker-presence-store'
import {
  claimLostWorkerRestart,
  WORKER_ACCOUNT_SWITCHED_STAGE
} from '../../db/worker-dispatch/worker-restart-resume'
import { RestartResumeHolds, type HeldWorker } from './restart-resume-holds'

export type WorkerAccountSwitchChange = {
  oldHandle: string | null
  switchTo: WorkerAccountGrantRefValue
  mutationId: string
  /** The rest its usage-limit report was about. */
  restGeneration: number
}

export type WorkerAccountSwitchOutcome =
  | 'switched'
  | 'not_at_rest'
  | 'busy'
  | 'refused'
  | 'stop_failed'
  | 'failed'

export abstract class RestartResumeHandoffs extends RestartResumeHolds {
  /** A pane that restored its own agent takes the Dispatch only once the work's home says go; on
   *  'superseded' its agent is stopped there, never asked to continue. */
  protected bindOnceHomeAgrees(
    dispatchId: string,
    worker: HeldWorker,
    handle: string
  ): Promise<void> {
    return this.bindAfterHomeAnswer(dispatchId, worker, handle).catch(() => this.giveUp(dispatchId))
  }

  private async bindAfterHomeAnswer(
    dispatchId: string,
    worker: HeldWorker,
    handle: string
  ): Promise<void> {
    if (worker.awaitingHome) {
      return
    }
    worker.awaitingHome = true
    // Without a home to ask, bind in this turn as callers that check the pane right after expect.
    const gate = this.deps.homeAnswer?.(dispatchId) ?? null
    const answer = gate ? await gate : null
    if (answer && (answer.verdict === 'superseded' || this.held.get(dispatchId) !== worker)) {
      await this.deps.stopAgent?.(handle).catch(() => false)
      this.giveUp(dispatchId)
      answer.settle()
      return
    }
    try {
      await this.bind(dispatchId, worker, handle)
    } finally {
      answer?.settle()
    }
  }

  /**
   * Its coordinator moves this resting worker to another account: the old agent ends first (one
   * conversation never has two writers), then the conversation reopens on the new login and the
   * turn the limit cut goes on once. Anything but a worker resting at that stop is left alone.
   */
  async resumeOnSwitchedAccount(
    dispatchId: string,
    change: WorkerAccountSwitchChange,
    fail: () => void
  ): Promise<WorkerAccountSwitchOutcome> {
    const db = this.deps.getDb()
    if (!db || this.held.has(dispatchId)) {
      return 'busy'
    }
    const rest = readWorkerPresence(db, dispatchId)
    // Still at the very stop the report was about: a worker that went on since is left alone.
    if (rest?.presence !== 'resting' || rest.generation !== change.restGeneration) {
      return 'not_at_rest'
    }
    const claim = claimLostWorkerRestart(db, dispatchId, WORKER_ACCOUNT_SWITCHED_STAGE)
    if (!claim) {
      return 'refused'
    }
    // Held before any await, so a concurrent switch or restart of this worker finds it taken.
    // Working, so the resumed agent is asked once to redo the turn the limit cut.
    const worker: HeldWorker = {
      claim: { ...claim, presence: 'working' },
      fail,
      switchTo: change.switchTo,
      mutationId: change.mutationId
    }
    this.held.set(dispatchId, worker)
    const stopped = change.oldHandle
      ? await (this.deps.stopAgent?.(change.oldHandle) ?? Promise.resolve(false)).catch(() => false)
      : true
    if (!stopped) {
      // Only this switch's own hold: a newer owner of the worker keeps its.
      if (this.held.get(dispatchId) === worker) {
        this.held.delete(dispatchId)
      }
      return 'stop_failed'
    }
    // Another owner took the worker while its old agent stopped: that one decides.
    if (this.held.get(dispatchId) !== worker) {
      return 'busy'
    }
    return (await this.reopen(dispatchId)) ? 'switched' : 'failed'
  }
}
