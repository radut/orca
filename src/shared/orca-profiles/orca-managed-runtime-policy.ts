import { BOT_TOOL_NAME_PATTERN } from '../bot-tools'
import type { OrcaManagedPolicyLoadState, OrcaManagedPolicySource } from './orca-managed-policy'
import {
  parseBooleanValue,
  parseIdListValue,
  readCaseInsensitiveKey
} from './orca-managed-policy-values'

const AGENT_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/

/** What the runtime that executes agents enforces on its own machine, for every client. */
export type ManagedRuntimePolicy = {
  allowedAgents?: string[]
  disableBypassPermissions?: true
  allowedMcpServers?: string[]
}

export function parseManagedRuntimePolicy(
  entries: readonly [string, unknown][],
  source: OrcaManagedPolicySource
): { ok: true; runtime?: ManagedRuntimePolicy } | { ok: false; state: OrcaManagedPolicyLoadState } {
  const fail = (error: string): { ok: false; state: OrcaManagedPolicyLoadState } => ({
    ok: false,
    state: { status: 'invalid', source, error }
  })
  const runtime: ManagedRuntimePolicy = {}

  const agentsEntry = readCaseInsensitiveKey(entries, 'allowedAgents')
  if (agentsEntry.found && agentsEntry.value !== undefined && agentsEntry.value !== null) {
    const parsed = parseIdListValue(agentsEntry.value, AGENT_ID_PATTERN)
    // An empty allowlist would lock every agent out; treat it as a mistake, not a policy.
    if (parsed === null || parsed.length === 0) {
      return fail('Invalid allowedAgents value in managed policy.')
    }
    runtime.allowedAgents = parsed
  }

  const bypassEntry = readCaseInsensitiveKey(entries, 'disableBypassPermissions')
  if (bypassEntry.found && bypassEntry.value !== undefined && bypassEntry.value !== null) {
    const parsed = parseBooleanValue(bypassEntry.value)
    if (parsed === null) {
      return fail('Invalid disableBypassPermissions value in managed policy.')
    }
    if (parsed) {
      runtime.disableBypassPermissions = true
    }
  }

  const mcpEntry = readCaseInsensitiveKey(entries, 'allowedMcpServers')
  if (mcpEntry.found && mcpEntry.value !== undefined && mcpEntry.value !== null) {
    const parsed = parseIdListValue(mcpEntry.value, BOT_TOOL_NAME_PATTERN)
    if (parsed === null) {
      return fail('Invalid allowedMcpServers value in managed policy.')
    }
    runtime.allowedMcpServers = parsed
  }

  return { ok: true, ...(Object.keys(runtime).length > 0 ? { runtime } : {}) }
}
