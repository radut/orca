import type { ManagedRuntimePolicy } from '../../../shared/orca-profiles/orca-managed-policy'
import { chatAsksNoApprovals } from '../../../shared/agent-launch/permissions/agent-chat-permission-support'
import { TUI_AGENT_CONFIG } from '../../../shared/agent-launch/catalog/tui-agent-config'
import type { TuiAgent } from '../../../shared/agent-launch/catalog/tui-agent'
import type { AgentChatPermissionMode } from '../../../shared/agent-launch/permissions/agent-chat-permission-mode'
import { getManagedPolicyState } from './managed-policy-state'

const ORGANIZATION_POLICY = "your organization's policy"

/** Final: a retry sends the same refused request, so RPC answers it as `forbidden`. */
export class ManagedPolicyRefusalError extends Error {
  readonly code = 'forbidden'
  constructor(message: string) {
    super(message)
    this.name = 'ManagedPolicyRefusalError'
  }
}

export function assertManagedAgentAllowed(agent: string): void {
  const refusal = managedAgentRefusal(agent)
  if (refusal) {
    throw new ManagedPolicyRefusalError(refusal)
  }
}

/** A chat that asks no approvals always runs with every tool, which a bypass ban forbids. */
export function assertManagedChatAllowed(agent: string): void {
  assertManagedAgentAllowed(agent)
  if (chatAsksNoApprovals(agent) && isBypassPermissionsBlockedByPolicy()) {
    throw new ManagedPolicyRefusalError(managedBypassRefusal(agent))
  }
}

/** Null when nothing is restricted; an invalid policy restricts everything (fail closed). */
function readRuntimePolicy(): ManagedRuntimePolicy | 'locked' | null {
  const state = getManagedPolicyState()
  if (state.status === 'invalid') {
    return 'locked'
  }
  return state.status === 'active' ? (state.policy.runtime ?? null) : null
}

export function managedAgentRefusal(agent: string): string | null {
  const policy = readRuntimePolicy()
  if (policy === 'locked' || (policy?.allowedAgents && !policy.allowedAgents.includes(agent))) {
    return `Agent ${agent} is not allowed by ${ORGANIZATION_POLICY}.`
  }
  return null
}

export function isManagedAgentBlocked(agent: string): boolean {
  return managedAgentRefusal(agent) !== null
}

export function isBypassPermissionsBlockedByPolicy(): boolean {
  const policy = readRuntimePolicy()
  return policy === 'locked' || policy?.disableBypassPermissions === true
}

export function managedBypassRefusal(agent: string): string {
  return `Full access for ${agent} is not allowed by ${ORGANIZATION_POLICY}. Choose another permission mode and remove custom permission flags.`
}

export function isMcpServerBlockedByPolicy(name: string): boolean {
  const policy = readRuntimePolicy()
  return (
    policy === 'locked' ||
    (policy?.allowedMcpServers !== undefined && !policy.allowedMcpServers.includes(name))
  )
}

export function assertMcpServersAllowedByPolicy(names: readonly string[]): void {
  const blocked = names.find(isMcpServerBlockedByPolicy)
  if (blocked !== undefined) {
    throw new ManagedPolicyRefusalError(
      `MCP server ${blocked} is not allowed by ${ORGANIZATION_POLICY}.`
    )
  }
}

/** Hosts show policy-blocked agents as disabled, so every client's pickers leave them out. */
export function withManagedDisabledAgents(disabled: readonly TuiAgent[]): TuiAgent[] {
  const blocked = (Object.keys(TUI_AGENT_CONFIG) as TuiAgent[]).filter(
    (agent) => isManagedAgentBlocked(agent) && !disabled.includes(agent)
  )
  return blocked.length === 0 ? [...disabled] : [...disabled, ...blocked]
}

export function showManagedDisabledAgents<T extends { disabledTuiAgents?: TuiAgent[] }>(
  settings: T
): T {
  return {
    ...settings,
    disabledTuiAgents: withManagedDisabledAgents(settings.disabledTuiAgents ?? [])
  }
}

/** A client writes back what it was shown; keep only the user's own choices, so lifting the policy restores them. */
export function keepOwnDisabledAgents<T extends { disabledTuiAgents?: TuiAgent[] }>(
  update: T,
  stored: readonly TuiAgent[] = []
): T {
  const next = update.disabledTuiAgents
  return next
    ? {
        ...update,
        disabledTuiAgents: next.filter(
          (agent) => !isManagedAgentBlocked(agent) || stored.includes(agent)
        )
      }
    : update
}

/** Chats lock what their host refuses, on every client that reads the chat's options. */
export function withManagedPermissionLocks<T extends object>(
  result: T
): T & { managedLockedPermissionModes?: readonly AgentChatPermissionMode[] } {
  return isBypassPermissionsBlockedByPolicy()
    ? { ...result, managedLockedPermissionModes: ['full-access'] }
    : result
}
