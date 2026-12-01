import type { SqlAgentSessionJournal as AgentSessionJournal } from '../../agent-session-journal/journal-sql-store'
import type { StructuredAgentSessionLogger } from '../host/structured-agent-session-logger'
import { hostStructuredAgentSessionCurrentWork } from '../observations/structured-agent-session-host-current-work'
import { structuredAgentSessionCommandRunning } from '../operations/structured-agent-session-command-turn'
import type { StructuredAgentSessionDeliveryOrder } from './structured-agent-session-delivery-order'
import { selectableStructuredSubmission } from './structured-agent-session-input-selection'

export function createStructuredAgentSessionDeliveryWake(input: {
  serialize: <T>(sessionId: string, task: () => Promise<T>) => Promise<T>
  order: StructuredAgentSessionDeliveryOrder
  workHost: Parameters<typeof hostStructuredAgentSessionCurrentWork>[0]
  wake: (sessionId: string) => Promise<void>
  logger: StructuredAgentSessionLogger
}) {
  const wakesQueued = new Set<string>()
  return (sessionId: string, journal: AgentSessionJournal): void => {
    if (wakesQueued.has(sessionId)) {
      return
    }
    wakesQueued.add(sessionId)
    void input
      .serialize(sessionId, async () => {
        wakesQueued.delete(sessionId)
        await input.order.reconcile(sessionId, journal)
        const work = await hostStructuredAgentSessionCurrentWork(input.workHost, sessionId)
        if (
          work &&
          !structuredAgentSessionCommandRunning(work) &&
          (await selectableStructuredSubmission(journal, work))
        ) {
          void input.wake(sessionId)
        }
      })
      .catch((error: unknown) => {
        wakesQueued.delete(sessionId)
        input.logger.warn('waking the delivery loop after a commit failed', {
          scope: 'delivery-wake',
          sessionId,
          error
        })
      })
  }
}
