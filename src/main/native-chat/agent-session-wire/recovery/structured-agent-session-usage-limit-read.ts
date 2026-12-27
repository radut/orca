import type { StructuredAgentSessionClientDelivery } from '../publication/subscribers/structured-agent-session-client-delivery'
import type { StructuredAgentSessionUsageLimitContinue } from './structured-agent-session-usage-limit-continue'

/** The usage-limit continue as the journal stands now, ahead of the next status publish. */
export function readState(
  host: { usageLimitContinue: Pick<StructuredAgentSessionUsageLimitContinue, 'readState'> },
  readCut: StructuredAgentSessionClientDelivery['readUsageLimitCut']
) {
  return async (id: string) => host.usageLimitContinue.readState(id, await readCut(id, true))
}
