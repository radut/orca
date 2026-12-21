import { OrchestrationError } from '../../orchestration/orchestration-error'
import {
  OPENCODE_MODEL_TRANSPORT_REFUSAL,
  OPENCODE_MODEL_CONFIG_REFUSAL,
  OPENCODE_MODEL_NOT_FOUND_REFUSAL,
  OPENCODE_MODEL_VERSION_REFUSAL,
  OPENCODE_MODEL_VERSION_UNREADABLE_REFUSAL
} from '../../../../shared/agent-launch/choices/agent-launch-model-preferences'
import type { SharedInstructionsSettings } from '../../../../shared/agent-instructions/shared-instructions'
import { withHostSharedInstructions } from '../../../agent-instructions/shared-instructions-terminal'
import type { AgentLaunchRuntime } from '../../../../shared/agent-launch/startup/agent-launch-runtime'
import { isWslShellName } from '../../../../shared/shell/launch/local-windows-terminal-runtime'
import { prepareOpenCodeModelStartupInputs } from '../../../opencode/model-launch/opencode-model-startup-plan'

/** The host's own launch inputs for a new workspace's agent, the owner's standing instructions included. */
export async function prepareWorktreeModelStartupInputs({
  inputs,
  environment,
  launchRuntime
}: {
  inputs: Parameters<typeof prepareOpenCodeModelStartupInputs>[0]['inputs']
  environment: {
    repo: { path: string }
    settings: SharedInstructionsSettings
    launchSource?: string
  }
  /** The repair error that refuses startup, when there is one. */
  launchRuntime: AgentLaunchRuntime | Error
}): ReturnType<typeof prepareOpenCodeModelStartupInputs> {
  const prepared = await prepareModelInputs({
    inputs,
    cwd: environment.repo.path,
    isWsl: !(launchRuntime instanceof Error) && isWslShellName(launchRuntime.pty.shellOverride)
  })
  return {
    ...prepared,
    inputs: await withHostSharedInstructions(prepared.inputs, environment.settings, environment)
  }
}

async function prepareModelInputs(
  options: Parameters<typeof prepareOpenCodeModelStartupInputs>[0]
): ReturnType<typeof prepareOpenCodeModelStartupInputs> {
  try {
    return await prepareOpenCodeModelStartupInputs(options)
  } catch (error) {
    // Compilation precedes creation: retain the legacy recipe here without repeating the plugin hook or RPC.
    if (
      !options.signal?.aborted &&
      error instanceof OrchestrationError &&
      error.code === 'capability_unsupported' &&
      [
        OPENCODE_MODEL_TRANSPORT_REFUSAL,
        OPENCODE_MODEL_CONFIG_REFUSAL,
        OPENCODE_MODEL_NOT_FOUND_REFUSAL,
        OPENCODE_MODEL_VERSION_REFUSAL,
        OPENCODE_MODEL_VERSION_UNREADABLE_REFUSAL
      ].includes(error.message)
    ) {
      return { inputs: options.inputs }
    }
    throw error
  }
}
