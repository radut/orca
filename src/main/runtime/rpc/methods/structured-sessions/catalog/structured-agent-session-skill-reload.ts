import {
  AGENT_SESSION_RELOAD_SKILLS_METHOD,
  type AgentSessionSkillReloadResult
} from '../../../../../../shared/agent-session/options/protocol/agent-session-skill-reload'
import { AgentSessionReloadSkillsParams } from '../../../../../../shared/rpc-contract/structured-agent-session/structured-agent-session-skill-reload-params'
import { defineMethod } from '../../../core'
import { requireInstalledStructuredHost } from '../creation/structured-agent-session-gate'

export const STRUCTURED_AGENT_SESSION_SKILL_RELOAD_METHODS = [
  defineMethod({
    name: AGENT_SESSION_RELOAD_SKILLS_METHOD,
    permission: 'workspace',
    share: 'not-shared',
    callers: {
      phone: 'execution-host',
      teammate: { class: 'scoped', hostWindow: 'none', member: false }
    },
    params: AgentSessionReloadSkillsParams,
    // Asks the running agent directly, outside the conversation's mutation queue, like `/mcp`.
    handler: async ({ sessionId }, ctx): Promise<AgentSessionSkillReloadResult> => {
      const host = await requireInstalledStructuredHost(ctx, sessionId)
      const saved = host.deps.store.getRecord(sessionId)
      const reload = saved && host.deps.agents.registration(saved.provider)?.adapter.reloadSkills
      if (!reload) {
        return { status: 'unsupported' }
      }
      // A starting agent reads skills from disk as it opens.
      if (host.reads?.agentRunning(sessionId) !== true || host.reads.agentStarting(sessionId)) {
        return { status: 'not-running' }
      }
      return reload(sessionId)
    }
  })
]
