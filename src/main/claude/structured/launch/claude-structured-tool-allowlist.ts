import { agentToolAllowlistRule } from '../../../../shared/agent-launch/permissions/agent-tool-allowlist'
import type { StructuredChatWorkspaceTrust } from '../../../agent-launch/trust/agent-workspace-trust-spawn'
import type { StructuredAgentLaunchPartResolver } from '../../../runtime/agent-session/launch/structured-agent-launch-composition'
import type { ClaudeStructuredLaunch } from './claude-structured-launch-types'
import { withClaudeWorkspaceTrust } from './claude-structured-workspace-trust'

/** Reads the chat's project list at each request, so a saved change applies without a restart. */
export function withClaudeToolAllowlist(
  part: StructuredAgentLaunchPartResolver<ClaudeStructuredLaunch>,
  lookup: StructuredChatWorkspaceTrust['workspaceToolAllowlist']
): StructuredAgentLaunchPartResolver<ClaudeStructuredLaunch> {
  if (!lookup) {
    return part
  }
  return async (basis, identity) => {
    const resolved = await part(basis, identity)
    const { location } = basis.record
    const toolAllowlist = () => agentToolAllowlistRule(lookup(location), 'claude')
    return { ...resolved, launch: { ...resolved.launch, toolAllowlist } }
  }
}

/** The workspace's trust, then its project's tool allowlist, over a Claude chat's launch. */
export function withClaudeWorkspacePolicy(
  part: StructuredAgentLaunchPartResolver<ClaudeStructuredLaunch>,
  trust: StructuredChatWorkspaceTrust | undefined
): StructuredAgentLaunchPartResolver<ClaudeStructuredLaunch> {
  return withClaudeToolAllowlist(
    withClaudeWorkspaceTrust(part, trust),
    trust?.workspaceToolAllowlist
  )
}
