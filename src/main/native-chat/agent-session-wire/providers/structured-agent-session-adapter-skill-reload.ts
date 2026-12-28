import type { AgentSessionSkillReloadResult } from '../../../../shared/agent-session/options/protocol/agent-session-skill-reload'

export type StructuredAgentSessionAdapterSkillReload = {
  /** `/reload`: the running agent re-reads skills from disk. */
  reloadSkills?(sessionId: string): Promise<AgentSessionSkillReloadResult>
}
