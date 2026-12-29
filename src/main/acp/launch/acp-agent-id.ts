import type { TuiAgent } from '../../../shared/agent-launch/catalog/tui-agent'
import { hasExplicitTuiLaunchCommand } from '../../../shared/agent-launch/startup/tui-agent-launch-command-override'
import {
  isCustomAcpAgentId,
  type CustomAcpAgentId
} from '../../../shared/agent-launch/custom-acp/custom-acp-agent'

/** A built-in agent, or one the host's settings define. */
export type AcpAgentId = TuiAgent | CustomAcpAgentId

export function isBuiltinAcpAgent(agent: AcpAgentId): agent is TuiAgent {
  return !isCustomAcpAgentId(agent)
}

/** Only a built-in agent's command setting replaces its managed runtime; a custom agent's command is its own. */
export function builtinCommandOverride(
  settings: Parameters<typeof hasExplicitTuiLaunchCommand>[0],
  agent: AcpAgentId
): boolean {
  return isBuiltinAcpAgent(agent) && hasExplicitTuiLaunchCommand(settings, agent)
}
