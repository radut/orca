import {
  agentLaunchQuotingShell,
  remoteExecutionPlatform,
  type AgentLaunchRuntime
} from '../../../../shared/agent-launch/startup/agent-launch-runtime'
import type { RuntimeStore } from '../../construction/runtime-store-contract'
import type { TerminalWorkspaceLaunchScope } from '../../orchestration/terminal-authority/structured-sessions/runtime-legacy-worker-terminal-recovery-types'
import type { TerminalCreateOptions } from './terminal-create-options'
import { resolveLocalLaunchRuntime } from './agent-launch-scope-runtime'
import {
  isQoderLaunchAgent,
  resolveQoderTerminalCommand
} from './qoder-terminal-command-resolution'
import { resolveStartupShell } from '../../../../shared/agent-launch/startup/tui-agent-startup-shell'

/** Each Qoder agent ships under a primary command and an alias; the launch runs whichever the machine has. */
export function resolveQoderLaunchCommand(
  launch: TerminalCreateOptions,
  workspace: TerminalWorkspaceLaunchScope,
  store: RuntimeStore,
  runtime: AgentLaunchRuntime | undefined
): Promise<TerminalCreateOptions> {
  if (!isQoderLaunchAgent(launch.launchAgent)) {
    return Promise.resolve(launch)
  }
  if (workspace.connectionId) {
    return resolveQoderTerminalCommand(launch, {
      connectionId: workspace.connectionId,
      shell: resolveStartupShell(remoteExecutionPlatform(workspace.path))
    })
  }
  const { fact, wsl } = resolveLocalLaunchRuntime(launch, workspace, store, runtime)
  return resolveQoderTerminalCommand(launch, {
    context: wsl ? { wslDistro: wsl.distro } : {},
    shell: agentLaunchQuotingShell(fact)
  })
}
