import type { OrchestrationDb } from '../../db/orchestration-db'
import type { ChatWorkerRunLiveness } from './chat-worker-error-escalation'

export type BackgroundWaitCustody = {
  /** Arms a recorded wait across a restart, once per process. Returns the report of a wait whose
   *  agent may be gone, for the Dispatch's own visit. */
  arm: (
    db: OrchestrationDb,
    dispatchId: string,
    liveness?: ChatWorkerRunLiveness
  ) => (() => Promise<void>) | undefined
  /** The sweep began: one that never reports back is bounded from here. `resuming` names the
   *  Dispatches it leaves to the restart resume, which no fallback arms either. */
  began: (resuming: (dispatchId: string) => boolean) => void
  /** Before any wait is armed: each recorded wait's Dispatch, and whether its chat's restart offer
   *  waits on a person, who alone then tells its coordinator. Their offer state is known from here. */
  mark: (db: OrchestrationDb, personDecides: ReadonlyMap<string, boolean>) => void
  /** Every recorded wait is armed: notices may go out. */
  settled: () => void
  /** The sweep stopped partway: only waits whose offer state was marked may go out before the bound. */
  stopped: () => void
}

/** Begins the custody's 10-minute bound before the restart sweep waits on what it needs first (a
 *  start's launch continuation, its restored owners), and returns the wrapper for each of those.
 *  One that never settles leaves every recorded wait to be armed at the bound; one that fails arms
 *  them at once (`stopped`). Either way their notices are held until the bound, as an unread offer
 *  state holds them. */
export function boundRestartSweep(
  stops: { backgroundWaits: { custody: BackgroundWaitCustody } },
  resume: { isResumingThisStart: (dispatchId: string) => boolean }
): <T>(prerequisite: Promise<T>) => Promise<T> {
  const { custody } = stops.backgroundWaits
  custody.began((dispatchId) => resume.isResumingThisStart(dispatchId))
  return (prerequisite) =>
    prerequisite.catch((error: unknown) => {
      custody.stopped()
      throw error
    })
}
