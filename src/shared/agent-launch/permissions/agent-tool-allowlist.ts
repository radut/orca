/** What happens to a tool the list does not name. */
export type AgentToolAllowlistUnmatched = 'ask' | 'deny'

export type AgentToolAllowlistRule = {
  /** Tool names (`Bash`, `mcp__server__tool`), or `mcp__server` / a trailing `*` for a prefix. */
  tools: string[]
  unmatched: AgentToolAllowlistUnmatched
}

/** Agents whose chats enforce the list today. */
export const AGENT_TOOL_ALLOWLIST_AGENTS = ['claude'] as const
export type AgentToolAllowlistAgent = (typeof AGENT_TOOL_ALLOWLIST_AGENTS)[number]

/** A project's list; an agent's own rule replaces the project's for that agent. */
export type RepoToolAllowlist = AgentToolAllowlistRule & {
  agents?: Partial<Record<AgentToolAllowlistAgent, AgentToolAllowlistRule>>
}

export type AgentToolAllowlistDecision = 'allow' | 'deny' | 'ask'

export const AGENT_TOOL_ALLOWLIST_DENIAL = "Not in this project's tool allowlist."

const MAX_TOOLS = 200
const TOOL_NAME = /^[A-Za-z0-9_.-]{1,200}\*?$/

export function parseAgentToolNames(value: unknown): string[] {
  const raw = typeof value === 'string' ? value.split(/[\s,]+/) : Array.isArray(value) ? value : []
  const names = raw
    .filter((entry): entry is string => typeof entry === 'string')
    .map((entry) => entry.trim())
    .filter((entry) => TOOL_NAME.test(entry))
  return [...new Set(names)].slice(0, MAX_TOOLS)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function normalizeRule(value: unknown): AgentToolAllowlistRule | undefined {
  if (!isRecord(value)) {
    return undefined
  }
  return {
    tools: parseAgentToolNames(value.tools),
    unmatched: value.unmatched === 'deny' ? 'deny' : 'ask'
  }
}

export function normalizeRepoToolAllowlist(value: unknown): RepoToolAllowlist | undefined {
  const base = normalizeRule(value)
  if (!base || !isRecord(value)) {
    return undefined
  }
  const rawAgents = value.agents
  const agents: RepoToolAllowlist['agents'] = {}
  for (const agent of AGENT_TOOL_ALLOWLIST_AGENTS) {
    const rule = isRecord(rawAgents) ? normalizeRule(rawAgents[agent]) : undefined
    if (rule) {
      agents[agent] = rule
    }
  }
  return Object.keys(agents).length > 0 ? { ...base, agents } : base
}

/** The rule a chat of `agent` follows; undefined keeps today's prompts. */
export function agentToolAllowlistRule(
  allowlist: RepoToolAllowlist | undefined,
  agent: AgentToolAllowlistAgent
): AgentToolAllowlistRule | undefined {
  return allowlist?.agents?.[agent] ?? allowlist
}

function namesTool(entry: string, toolName: string): boolean {
  if (entry.endsWith('*')) {
    return toolName.startsWith(entry.slice(0, -1))
  }
  // Claude's own rules read a bare `mcp__server` as every tool of that server.
  return (
    toolName === entry ||
    (entry.startsWith('mcp__') &&
      entry.split('__').length === 2 &&
      toolName.startsWith(`${entry}__`))
  )
}

export function decideAgentToolAllowlist(
  rule: AgentToolAllowlistRule | undefined,
  toolName: string
): AgentToolAllowlistDecision {
  if (!rule || !toolName) {
    return 'ask'
  }
  if (rule.tools.some((entry) => namesTool(entry, toolName))) {
    return 'allow'
  }
  return rule.unmatched === 'deny' ? 'deny' : 'ask'
}

/** Normalizes an update's tool allowlist in place: a malformed list is dropped, never saved. */
export function withSanitizedToolAllowlist<T extends { toolAllowlist?: unknown }>(updates: T): T {
  if ('toolAllowlist' in updates) {
    const toolAllowlist = normalizeRepoToolAllowlist(updates.toolAllowlist)
    if (toolAllowlist === undefined) {
      delete updates.toolAllowlist
    } else {
      ;(updates as { toolAllowlist?: RepoToolAllowlist }).toolAllowlist = toolAllowlist
    }
  }
  return updates
}
