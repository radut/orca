import { applyRemoteViewerLaunchEnv } from '../../terminal/launch/remote-viewer-launch-env'
import type { RuntimeManagedWorktreeCreateArgs } from '../creation/runtime-managed-worktree-create-types'
import { isTuiAgentEnabled } from '../../../../shared/agent-launch/catalog/tui-agent-selection'
import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'
import {
  refreshGitBashForConfiguredShell,
  type SetupGitBashProbe
} from '../../../pty/shell-startup/git-bash'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import {
  type buildWorktreeStartupForDraft,
  resolveWorktreeCreateAgentStartup
} from './runtime-worktree-agent-startup'
import { assertManagedAgentAllowed } from '../../../orca-profiles/managed-policy/managed-runtime-policy'
import { assertAgentLaunchWithinManagedPermissions } from '../../../agent-launch/managed-permission-launch-refusal'

type AgentBuilder = Parameters<typeof resolveWorktreeCreateAgentStartup>[1]
type AgentBuildArgs = Parameters<AgentBuilder>
/** The new worktree's base and this create's account: a Claude launch reads both for project MCP. */
type CreateLaunchInputs = { baseRef?: string; accountEnv?: Record<string, string> }

type StartupBuilders = {
  agent: (
    agent: AgentBuildArgs[0],
    prompt: AgentBuildArgs[1],
    preferences: AgentBuildArgs[2],
    inputs: AgentBuildArgs[3] & CreateLaunchInputs
  ) => ReturnType<AgentBuilder>
  draft: (
    draft: string,
    requestedAgent?: TuiAgent,
    launchSource?: string,
    inputs?: Pick<
      RuntimeManagedWorktreeCreateArgs,
      'createdWithAgent' | 'startupAgentArgs' | 'startupSessionOptions' | 'startupLaunchPreferences'
    >
  ) => ReturnType<typeof buildWorktreeStartupForDraft>
}

/** What the new workspace's first terminal launches, refusing a disabled agent. */
export async function resolveManagedWorktreeCreateStartup(
  args: Omit<RuntimeManagedWorktreeCreateArgs, 'repoSelector' | 'name'>,
  settings: Partial<Pick<GlobalSettings, 'disabledTuiAgents' | 'terminalWindowsShell'>>,
  build: StartupBuilders,
  sharedGitBashProbe?: SetupGitBashProbe
) {
  const { disabledTuiAgents } = settings
  // A caller's own startup command is already quoted for the shell it last knew about.
  const gitBashProbe = args.startup
    ? undefined
    : (sharedGitBashProbe ??
      (await refreshGitBashForConfiguredShell(settings.terminalWindowsShell)))
  const requestedAgent = args.startupAgent ?? args.createdWithAgent
  for (const agent of [
    args.startup || args.startupAgent || args.startupDraft ? requestedAgent : undefined,
    args.startupDraftAgent,
    args.startupDraftPaste?.agent
  ]) {
    if (agent) {
      assertManagedAgentAllowed(agent)
    }
  }
  const requestedAgentEnabled =
    requestedAgent !== undefined ? isTuiAgentEnabled(requestedAgent, disabledTuiAgents) : false
  if ((args.startup || args.startupAgent) && requestedAgent && !requestedAgentEnabled) {
    throw new Error('Selected agent is disabled. Choose an enabled agent before creating.')
  }
  if (
    args.startup &&
    args.startupDraftPaste &&
    !isTuiAgentEnabled(args.startupDraftPaste.agent, disabledTuiAgents)
  ) {
    throw new Error('Selected agent is disabled. Choose an enabled agent before creating.')
  }
  const agentStartup = args.startupDraft
    ? null
    : await resolveWorktreeCreateAgentStartup(args, (agent, prompt, preferences, inputs) =>
        build.agent(agent, prompt, preferences, {
          ...inputs,
          ...(args.baseBranch ? { baseRef: args.baseBranch } : {}),
          ...(args.startupAccountEnv ? { accountEnv: args.startupAccountEnv } : {})
        })
      )
  const draftStartup =
    !args.startup && !agentStartup && args.startupDraft
      ? await build.draft(
          args.startupDraft,
          args.startupDraftAgent ?? requestedAgent,
          args.startupLaunchSource,
          args
        )
      : null
  const resolvedStartupBase = args.startup ?? agentStartup?.startup ?? draftStartup?.startup
  const resolvedStartup =
    !args.startup && draftStartup && args.startupAccountEnv
      ? {
          ...draftStartup.startup,
          env: { ...draftStartup.startup.env, ...args.startupAccountEnv }
        }
      : resolvedStartupBase
  const effectiveStartup = resolvedStartup
    ? applyRemoteViewerLaunchEnv(
        resolvedStartup,
        args.terminalImageViewerSupported,
        resolvedStartup.launchAgent ??
          args.startupAgent ??
          args.createdWithAgent ??
          agentStartup?.agent ??
          draftStartup?.agent
      )
    : undefined
  const effectiveStartupFollowup = agentStartup?.followup
  const startupLaunchRuntime = args.startup
    ? undefined
    : (agentStartup ?? draftStartup)?.launchRuntime
  const effectiveCreatedWithAgent = args.startup
    ? args.createdWithAgent
    : (agentStartup?.agent ??
      draftStartup?.agent ??
      (requestedAgentEnabled ? requestedAgent : undefined))
  const effectiveDraftPaste = args.startupDraftPaste ?? draftStartup?.draftPaste
  const startedAgent = effectiveStartup?.launchAgent ?? effectiveCreatedWithAgent
  if (effectiveStartup && startedAgent) {
    assertManagedAgentAllowed(startedAgent)
    // The built command already carries flags compiled from session options and launch preferences.
    assertAgentLaunchWithinManagedPermissions({
      agent: startedAgent,
      texts: [effectiveStartup.command],
      env: effectiveStartup.env,
      platform:
        startupLaunchRuntime && !(startupLaunchRuntime instanceof Error)
          ? startupLaunchRuntime.platform
          : process.platform,
      shell: undefined
    })
  }
  return {
    effectiveStartup,
    effectiveStartupFollowup,
    startupLaunchRuntime,
    effectiveCreatedWithAgent,
    effectiveDraftPaste,
    gitBashProbe
  }
}
