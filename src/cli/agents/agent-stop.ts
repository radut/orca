import { HOSTS_BEFORE, isMethodMissing } from '#shared/older-versions/hosts-before'
import type { CommandHandler } from '../dispatch/dispatch'
import { getRequiredStringFlag } from '../arguments/flags'
import { printResult } from '../output/command-result-output'
import { RuntimeClientError } from '../runtime/connection/types'
import type { RuntimeClient } from '../runtime/client'
import type { RuntimeRpcSuccess } from '#shared/remote-runtime/rpc/runtime-rpc-envelope'
import { normalizeAgentReference } from '../tab-reference/copied-tab-reference'
import type { AgentStopResult } from '#shared/agent-conversations/agent-conversation-contracts'
import { ORCA_SESSION_ADDRESS_PREFIX } from '#shared/agent-session/identity/orca-session-address-prefix'

/** The chat's own Stop, by Orca session ID; a host that predates it says which Orca to update. */
export async function callAgentStop(
  client: RuntimeClient,
  id: string,
  signal?: AbortSignal
): Promise<RuntimeRpcSuccess<AgentStopResult>> {
  return client
    .call('agent.stop', { id: normalizeAgentReference(id) }, { signal })
    .catch((error: unknown) => {
      throw isMethodMissing(error, HOSTS_BEFORE.v1_4_327)
        ? new RuntimeClientError(
            'incompatible_runtime',
            `This Orca host doesn't have \`orca agent stop\` yet. Update Orca on ${client.environmentSelector ?? 'this computer'}.`
          )
        : error
    })
}

export const AGENT_STOP_HANDLERS: Record<string, CommandHandler> = {
  'agent stop': async ({ flags, client, json }) => {
    const response = await callAgentStop(client, getRequiredStringFlag(flags, 'id'))
    const result = response.result
    if (result.status === 'refused') {
      throw new RuntimeClientError(result.code, `${result.message} Nothing was stopped.`)
    }
    printResult(response, json, formatAgentStop)
  }
}

function formatAgentStop(result: AgentStopResult): string {
  const id = `${ORCA_SESSION_ADDRESS_PREFIX}${result.orcaSessionId}`
  return result.status === 'stopped'
    ? `Stopped ${id}'s turn.`
    : `${id} had no turn running; nothing to stop.`
}
