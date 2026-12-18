// Custom ACP agents come from settings, which can change while the host runs.

import type { StructuredAgentLateRegistrations } from '../../../native-chat/agent-session-wire/providers/structured-agent-registry'
import { listCustomAcpAgents } from '../../../acp/custom/custom-acp-agent-registry'
import type {
  StructuredAgentAdapterContext,
  StructuredAgentRuntimeAdapter
} from './structured-agent-runtime-registration-types'
import { customAcpRuntimeRegistration } from './structured-agent-runtime-registrations'

export function customAcpLateRegistrations(
  context: StructuredAgentAdapterContext,
  builtIn: readonly { adapter: StructuredAgentRuntimeAdapter }[]
): {
  late: StructuredAgentLateRegistrations
  /** Every adapter built so far, a removed agent's included, so closing the host closes its chats. */
  adapters: readonly StructuredAgentRuntimeAdapter[]
  /** The built-in adapters and every custom one built so far. */
  allAdapters: () => StructuredAgentRuntimeAdapter[]
  /** Called before shutdown snapshots the adapters, so none is created that it would not close. */
  closing: () => void
  /** Stops creating adapters, then closes every chat of the built-in and custom ones. */
  closeAll: () => Promise<void>
} {
  const adapters: StructuredAgentRuntimeAdapter[] = []
  const allAdapters = () => [...builtIn.map((registration) => registration.adapter), ...adapters]
  let closing = false
  return {
    adapters,
    allAdapters,
    closeAll: async () => {
      closing = true
      await Promise.all(allAdapters().map((adapter) => adapter.closeAll()))
    },
    closing: () => {
      closing = true
    },
    late: {
      definition: (agent) => customAcpRuntimeRegistration(agent)?.definition ?? null,
      createAdapter: (agent) => {
        const registration = closing ? null : customAcpRuntimeRegistration(agent)
        if (!registration) {
          throw new Error(
            closing
              ? `structured agent ${agent} cannot start while the host closes`
              : `structured agent ${agent} is not defined on this host`
          )
        }
        const created = registration.createAdapter(context)
        adapters.push(created)
        return created
      },
      agents: () => listCustomAcpAgents().map(({ id }) => id)
    }
  }
}
