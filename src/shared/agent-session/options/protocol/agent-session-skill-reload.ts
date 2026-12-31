export const AGENT_SESSION_RELOAD_SKILLS_METHOD = 'agentSession.reloadSkills' as const

/** How one part of `/reload` ended; `count` is how many the agent lists after it. */
export type AgentSessionReloadPart = { status: 'reloaded'; count: number } | { status: 'failed' }

/** `/reload`'s answer. Only Claude reports output styles; plugins, hooks and MCP servers are never reloaded. */
export type AgentSessionSkillReloadResult =
  | { status: 'reloaded'; skills: AgentSessionReloadPart; outputStyles?: AgentSessionReloadPart }
  /** At rest: the next start reads skills from disk anyway. */
  | { status: 'not-running' }
  | { status: 'unsupported' }
