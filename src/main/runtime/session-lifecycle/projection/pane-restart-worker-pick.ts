import type { PaneRestartWorker } from '../../terminal/lifecycle/pane-restart-worker'
import type { PaneRestartSession } from './restart-agent-pane-types'

/** The worker a restart reports through: an at-rest pane's own (captured now if none was given),
 *  a manual move's given one, else none. */
export function paneRestartWorker(
  session: Pick<PaneRestartSession, 'alreadyAtRest' | 'manualMove' | 'worker'>,
  capture: () => PaneRestartWorker
): PaneRestartWorker | undefined {
  return session.alreadyAtRest
    ? (session.worker ?? capture())
    : session.manualMove
      ? session.worker
      : undefined
}
