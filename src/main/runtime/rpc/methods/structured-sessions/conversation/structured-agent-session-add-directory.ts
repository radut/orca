import { defineMethod } from '../../../core'
import { requireInstalledStructuredHost } from '../creation/structured-agent-session-gate'
import { requirePersonInteractionCaller } from './structured-agent-session-prompt-response'
import { addStructuredAgentSessionDirectory } from '../../../../../native-chat/agent-session-wire/operations/structured-agent-session-add-directory'
import { AgentSessionAddDirectoryParams } from '#shared/rpc-contract/structured-agent-session/structured-agent-session-add-directory-params'
import type { RpcResultByMethod } from '#shared/rpc-contract/rpc-result-by-method'

export const STRUCTURED_AGENT_SESSION_ADD_DIRECTORY_METHODS = [
  defineMethod({
    name: 'agentSession.addDirectory',
    permission: 'workspace',
    share: 'not-shared',
    // It widens what the agent may touch, so only the person typing in this host's chat may.
    callers: { phone: 'refused', teammate: 'refused' },
    params: AgentSessionAddDirectoryParams,
    handler: async (params, ctx): Promise<RpcResultByMethod['agentSession.addDirectory']> => {
      requirePersonInteractionCaller(ctx, 'add a folder to a chat')
      const host = await requireInstalledStructuredHost(ctx, params.sessionId)
      return addStructuredAgentSessionDirectory(host, params.sessionId, params.path)
    }
  })
]
