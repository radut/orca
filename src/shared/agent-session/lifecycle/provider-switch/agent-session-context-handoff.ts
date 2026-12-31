import type { StructuredAgentId } from '../provider-handles/agent-session-provider-handle'

/** The row recording what the first turn after an in-chat harness switch carried to the new agent. */
export const AGENT_SESSION_CONTEXT_HANDOFF_PRESENTATION = 'context-handoff' as const
/** The most handed-off text a marker keeps for the person to read back. */
export const MAX_CONTEXT_HANDOFF_ROW_CHARS = 64_000

/** On the row recording what the first turn after a switch carried to the new harness. */
export type AgentSessionContextHandoffRow = {
  fromAgent: StructuredAgentId
  toAgent: StructuredAgentId
  /** User turns carried, and those left out of the excerpt. */
  turns: number
  omittedTurns: number
  /** Estimated tokens of the carried text. */
  tokens: number
  /** The new agent was pointed at a file holding the whole chat record. */
  fullRecord?: true
  /** The text the new agent received, clipped for display. */
  text: string
}

export function contextHandoffItemId(switchedAtFence: number): string {
  return `context-handoff:fence-${switchedAtFence}`
}
