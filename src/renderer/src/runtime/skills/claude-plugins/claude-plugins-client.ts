import {
  CLAUDE_PLUGIN_MANAGER_CAPABILITY,
  type ClaudeAvailablePlugin,
  type ClaudePluginAction,
  type ClaudePluginActionResult,
  type ClaudePluginInventory
} from '../../../../../shared/claude-plugins/claude-plugin-manager-contract'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { runtimeEnvironmentSupportsCapability } from '../../rpc/compatibility/runtime-capability-proof'
import { callRuntimeRpc } from '../../rpc/calls/runtime-rpc-call'

const LIST_TIMEOUT_MS = 90_000
const ACTION_TIMEOUT_MS = 6 * 60_000

export async function runtimeTargetSupportsClaudePlugins(
  target: RuntimeClientTarget
): Promise<boolean> {
  return (
    target.kind === 'local' ||
    runtimeEnvironmentSupportsCapability(target.environmentId, CLAUDE_PLUGIN_MANAGER_CAPABILITY)
  )
}

export function listClaudePlugins(target: RuntimeClientTarget): Promise<ClaudePluginInventory> {
  return callRuntimeRpc<ClaudePluginInventory>(target, 'claudePlugins.list', undefined, {
    timeoutMs: LIST_TIMEOUT_MS
  })
}

export function listAvailableClaudePlugins(
  target: RuntimeClientTarget
): Promise<ClaudeAvailablePlugin[]> {
  return callRuntimeRpc<ClaudeAvailablePlugin[]>(target, 'claudePlugins.listAvailable', undefined, {
    timeoutMs: LIST_TIMEOUT_MS
  })
}

export function runClaudePluginAction(
  target: RuntimeClientTarget,
  action: ClaudePluginAction
): Promise<ClaudePluginActionResult> {
  return callRuntimeRpc<ClaudePluginActionResult>(target, 'claudePlugins.run', action, {
    timeoutMs: ACTION_TIMEOUT_MS
  })
}
