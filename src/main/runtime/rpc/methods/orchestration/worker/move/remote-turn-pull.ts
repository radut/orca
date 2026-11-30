import type { OrcaRuntimeService } from '../../../../../orca-runtime'
import { getRemoteRunLink } from '../../../../../orchestration/db/remote-owned/remote-run-links'
import { ARCHIVE_HERE, relayLatestTurn } from './session-archive-relay'

type Pull = { running: boolean; again: boolean }
const pulls = new Map<string, Pull>()

/**
 * A worker on a paired server sent mail (its rest report among it): copy its newest archived turn
 * to this Orca, so the work can resume elsewhere if that host sleeps or is lost. Nothing is copied
 * when both share one archive root; a host that archives nothing answers with nothing to copy.
 */
export function pullRemoteTurnAfterMail(
  runtime: OrcaRuntimeService,
  conversationId: string,
  payload: string
): void {
  const ref = workerOf(payload)
  const link = ref ? getRemoteRunLink(runtime.getOrchestrationDb(), conversationId) : undefined
  if (!ref || !link) {
    return
  }
  const pull = pulls.get(ref.dispatchId)
  if (pull) {
    pull.again = true
    return
  }
  const started: Pull = { running: true, again: false }
  pulls.set(ref.dispatchId, started)
  void (async () => {
    try {
      do {
        started.again = false
        await relayLatestTurn(runtime, ref, { kind: 'server', link }, ARCHIVE_HERE).catch(
          () => undefined
        )
      } while (started.again)
    } finally {
      pulls.delete(ref.dispatchId)
    }
  })()
}

function workerOf(payload: string): { taskId: string; dispatchId: string } | null {
  try {
    const parsed: unknown = JSON.parse(payload)
    const dispatchId =
      parsed && typeof parsed === 'object' ? Reflect.get(parsed, 'dispatchId') : null
    const taskId = parsed && typeof parsed === 'object' ? Reflect.get(parsed, 'taskId') : null
    return typeof dispatchId === 'string' && typeof taskId === 'string'
      ? { taskId, dispatchId }
      : null
  } catch {
    return null
  }
}
