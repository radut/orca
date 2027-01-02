import { withoutBlockedFullAccess } from '../../../../../shared/agent-launch/permissions/agent-full-access-args'
import { readRuntimeStatuses } from '@/store/slices/runtime-status/views/runtime-status-owner'
import { getConnectionIdFromState } from '@/lib/workspace/ownership/connection-owner-resolution'
import { useAppStore } from '@/store/index'
import { buildAgentResumeStartupPlan } from '../../../../../shared/agent-launch/startup/tui-agent-resume-startup'
import * as launchTargets from '@/lib/agent-session/resume/agent-resume-launch-target'
import { getExecutionHostIdForWorktree } from '@/lib/workspace/ownership/worktree-runtime-owner'
import {
  clientRunsWorkspace,
  runtimeEnvironmentIdUnlessTwin
} from '@/lib/workspace/ownership/resolve-owner'
import {
  createLocalRuntimeProjectLookup,
  getLocalProjectExecutionRuntimeContext
} from '@/runtime/hosts/preflight/local-preflight-context'
import { getIndexedReposById } from '@/store/repos/repository-catalog-index'
import { repoMatchesHostIdentity } from '@/store/repos/repo-host-identity'
import { isSessionHeldByAnotherPane } from '@/lib/agent-session/identity/claude-session-pane-holders'
import { makePaneKey } from '../../../../../shared/workspace-layout/stable-pane-id'
import {
  conversationAgentOf,
  resolveRecordedFreshLaunch,
  savedLaunchConfigOf
} from '#shared/agent-session/lifecycle/resume/custom-agent-resume'
import { readAgentLaunchPreferencesForWorktree } from '@/runtime/agent-launch-settings/use-host-agent-launch-preferences'
import { normalizeAgentProviderSession } from '../../../../../shared/agent-session/lifecycle/agent-session-resume'
import type {
  AgentProviderSessionMetadata,
  ResumableTuiAgent,
  SleepingAgentLaunchConfig
} from '../../../../../shared/agent-session/lifecycle/agent-session-resume'
import { resolveResumeLaunchRecipe } from '../../../../../shared/agent-launch/choices/resume-launch-recipe'
import { resolveAgentLaunchCommand } from '../../../../../shared/agent-launch/startup/tui-agent-launch-command'
import { resolveStartupShell } from '../../../../../shared/agent-launch/startup/tui-agent-startup-shell'
import { withPowerShellCallOperator } from '../../../../../shared/agent-launch/startup/powershell-call-operator'
import { withFreshOmpLaunch } from '#shared/agent-launch/startup/omp-fresh-launch'
import { recordedFreshAntigravityRestartStartup } from './antigravity-fresh-restart-startup'
import { paneStillRunsAgent } from './pane-still-runs-agent'
import { withoutResumePointers } from './agent-restart-launch-config'
import type { AppState } from '@/store/types'
import type { AccountRestartAgent } from '@/store/terminals/terminal-contracts'
import type { ProjectExecutionRuntimeResolution } from '../../../../../shared/execution-host/project-execution-runtime'
import type { TuiAgent } from '#shared/agent-launch/catalog/tui-agent'
import type {
  AccountRestartPane,
  AccountRestartStartupLookupCache,
  AccountRestartTarget,
  AgentAccountRestartStartup,
  PaneAgentRestartStartup
} from './pane-agent-restart-startup'
export {
  CODEX_WINDOWS_RESTART_UNAVAILABLE,
  isWindowsCodexRestartKeptRunning,
  notifyWindowsCodexRestartKeptOldAccount,
  showWindowsCodexRestartRefusal
} from './windows-codex-restart-refusal'

export type {
  AccountRestartPane,
  AccountRestartStartupLookupCache,
  AgentAccountRestartStartup,
  PaneAgentRestartStartup
}

export function createAccountRestartStartupLookupCache(
  state: Pick<AppState, 'projects'>
): AccountRestartStartupLookupCache {
  return {
    projectLookup: createLocalRuntimeProjectLookup(state.projects),
    projectRuntimeByWorktreeId: new Map()
  }
}

function readCachedLocalProjectRuntime(
  state: AppState,
  worktreeId: string,
  lookupCache?: AccountRestartStartupLookupCache
): ProjectExecutionRuntimeResolution | undefined {
  if (!lookupCache) {
    return getLocalProjectExecutionRuntimeContext(state, worktreeId)
  }
  if (lookupCache.projectRuntimeByWorktreeId.has(worktreeId)) {
    return lookupCache.projectRuntimeByWorktreeId.get(worktreeId)
  }
  const resolved = getLocalProjectExecutionRuntimeContext(
    state,
    worktreeId,
    undefined,
    undefined,
    undefined,
    lookupCache.projectLookup
  )
  lookupCache.projectRuntimeByWorktreeId.set(worktreeId, resolved)
  return resolved
}

/**
 * The resume startup for the pane's own session, or null when it has none to name.
 * Capture it before restart clears the old pane's status.
 */
export function resolveAgentAccountRestartResumeStartup(
  agent: AccountRestartAgent,
  args: AccountRestartPane
): AgentAccountRestartStartup | null {
  const state = useAppStore.getState()
  const paneKey = makePaneKey(args.tabId, args.leafId)
  const entry = state.agentStatusByPaneKey.get(paneKey)
  const sleeping = state.sleepingAgentSessionsByPaneKey[paneKey]
  const agentType = conversationAgentOf(entry?.agentType ?? sleeping?.agent, entry?.harness)
  if (agentType !== agent) {
    return null
  }
  if (agent === 'claude' && entry?.executionHost === 'shared') {
    return null
  }
  const providerSession =
    normalizeAgentProviderSession(entry?.providerSession) ??
    normalizeAgentProviderSession(sleeping?.agent === agent ? sleeping.providerSession : undefined)
  if (!providerSession) {
    return null
  }
  const projectRuntime = readCachedLocalProjectRuntime(state, args.worktreeId, args.lookupCache)
  // Why Codex only: a WSL Claude resume reads the guest's selected-account pointer at launch.
  if (
    agent === 'codex' &&
    projectRuntime?.status === 'resolved' &&
    projectRuntime.runtime.kind === 'wsl'
  ) {
    return null
  }
  // A live invocation takes the one decision's answer, none included.
  const launchConfig = entry
    ? savedLaunchConfigOf(
        entry.agentType,
        state.getAgentLaunchConfigForStatusEntry(entry),
        entry.harness
      )
    : sleeping?.agent === agent
      ? sleeping.launchConfig
      : undefined
  const startup = buildPaneAgentResumeStartup({ agent, providerSession, launchConfig }, args)
  return startup ? { ...startup, launchAgent: agent } : null
}

/** The `--resume` startup for a named conversation, with the launch recipe it was started with. */
export function buildPaneAgentResumeStartup(
  source: {
    agent: ResumableTuiAgent
    providerSession: AgentProviderSessionMetadata
    launchConfig?: SleepingAgentLaunchConfig
  },
  args: AccountRestartPane
): PaneAgentRestartStartup | null {
  const { agent, providerSession, launchConfig } = source
  const state = useAppStore.getState()
  const resumeTarget = resolveAccountRestartLaunchTarget(
    state,
    args,
    readCachedLocalProjectRuntime(state, args.worktreeId, args.lookupCache)
  )
  const resolvedTabStartupCwd =
    args.startupCwd !== undefined
      ? (args.startupCwd ?? undefined)
      : state.tabsByWorktree[args.worktreeId]?.find((tab) => tab.id === args.tabId)?.startupCwd
  const startupPlan = buildAgentResumeStartupPlan({
    agent,
    providerSession,
    cmdOverrides: state.settings?.agentCmdOverrides ?? {},
    ...resolveResumeLaunchRecipe(
      launchConfig,
      agent,
      providerSession,
      // Why null: this client's proxy and CA paths are wrong on a paired server.
      clientRunsWorkspace(state, args.worktreeId) ? state.settings : null
    ),
    platform: resumeTarget.platform,
    agentHostPlatform: resumeTarget.agentHostPlatform,
    shell: resumeTarget.shell,
    // Both restart executors spawn in the tab's start folder.
    launchCwd:
      resolvedTabStartupCwd ??
      state.getKnownWorktreeById(
        args.worktreeId,
        getExecutionHostIdForWorktree(state, args.worktreeId)
      )?.path
  })
  if (!startupPlan) {
    return null
  }
  return {
    startupCommandDelivery: 'shell-ready',
    launchAgent: agent,
    command: startupPlan.launchCommand,
    ...(startupPlan.env ? { env: startupPlan.env } : {}),
    launchConfig: startupPlan.launchConfig,
    // Main repins launch home only when the spawn names its resumed session; keep that identity with the account move.
    resumeProviderSession: providerSession
  }
}

/** Account-switch startup: Codex and Antigravity can relaunch fresh; Claude requires its recorded conversation. */
export function buildPaneAccountRestartStartup(
  agent: AccountRestartAgent,
  args: AccountRestartPane
): AgentAccountRestartStartup | null {
  const resume = resolveAgentAccountRestartResumeStartup(agent, args)
  const sessionId = resume?.resumeProviderSession?.id
  // Why here: another pane may have resumed the session since the restart was queued.
  if (
    agent === 'claude' &&
    sessionId &&
    isSessionHeldByAnotherPane(
      useAppStore.getState(),
      makePaneKey(args.tabId, args.leafId),
      sessionId
    )
  ) {
    return null
  }
  if (resume || agent === 'claude') {
    return resume
  }
  // Why: a fresh agy replaces whatever runs there, so the pane must still show agy, not another agent or its shell.
  if (agent === 'antigravity') {
    if (!paneStillRunsAgent(agent, args)) {
      return null
    }
    const state = useAppStore.getState()
    const recorded = recordedFreshAntigravityRestartStartup(state, args, () =>
      resolveAccountRestartLaunchTarget(
        state,
        args,
        readCachedLocalProjectRuntime(state, args.worktreeId, args.lookupCache)
      )
    )
    if (recorded) {
      return recorded
    }
  }
  return buildFreshAccountRestartStartup(agent, args)
}

export function buildFreshAccountRestartStartup(
  agent: Exclude<AccountRestartAgent, 'claude'>,
  args: AccountRestartTarget
): AgentAccountRestartStartup {
  return { ...buildPaneAgentFreshStartup(agent, args), launchAgent: agent }
}

/** A fresh launch of `agent`, keeping the recorded launch command, arguments and env when known. */
export function buildPaneAgentFreshStartup(
  agent: TuiAgent,
  args: AccountRestartTarget,
  recordedLaunch?: SleepingAgentLaunchConfig
): PaneAgentRestartStartup {
  const state = useAppStore.getState()
  const overrides = state.settings?.agentCmdOverrides ?? {}
  const target = resolveAccountRestartLaunchTarget(
    state,
    args,
    getLocalProjectExecutionRuntimeContext(state, args.worktreeId)
  )
  const shell = resolveStartupShell(target.platform, target.shell)
  // A custom agent's saved record names only its id: start what it names on its host, never plain Claude.
  const launchConfig = recordedLaunch
    ? resolveRecordedFreshLaunch(
        recordedLaunch,
        shell,
        readAgentLaunchPreferencesForWorktree(state, args.worktreeId).customCliAgents ?? []
      )
    : undefined
  if (launchConfig === null) {
    throw new Error('custom_agent_unavailable')
  }
  const recorded = launchConfig?.agentCommand
  const { agentEnv: env, ...launch } = withoutBlockedFullAccess(
    {
      cmdOverrides: recorded ? { ...overrides, [agent]: recorded } : overrides,
      // A recorded command already carries its arguments; pass them through one field only.
      agentArgs: recorded ? null : launchConfig?.agentArgs || null,
      agentEnv: launchConfig?.agentEnv ?? null
    },
    { agent, platform: target.platform, shell }
  )
  const command = resolveAgentLaunchCommand({
    ...launch,
    agent,
    platform: target.platform,
    agentHostPlatform: target.agentHostPlatform,
    shell
  })
  if (!command.ok) {
    throw new Error(command.error)
  }
  // A bare omp would reopen the folder's last session when its own auto-resume is on.
  const freshCommand =
    agent === 'omp' ? withFreshOmpLaunch(command.command, shell) : command.command
  return {
    command: withPowerShellCallOperator(freshCommand, target.shell),
    startupCommandDelivery: 'shell-ready',
    launchAgent: agent,
    ...(env && Object.keys(env).length > 0 ? { env } : {}),
    ...(launchConfig ? { launchConfig: withoutResumePointers(launchConfig) } : {})
  }
}

function resolveAccountRestartLaunchTarget(
  state: AppState,
  args: AccountRestartTarget,
  projectRuntime: ProjectExecutionRuntimeResolution | undefined
): launchTargets.AgentResumeLaunchTarget {
  const executionHostId = getExecutionHostIdForWorktree(state, args.worktreeId)
  const worktree = state.getKnownWorktreeById(args.worktreeId, executionHostId)
  const repo = worktree
    ? getIndexedReposById(state.repos, worktree.repoId).find((entry) =>
        repoMatchesHostIdentity(entry, worktree.repoId, executionHostId)
      )
    : null
  // Why: a folder or nested-SSH workspace on a server runs on its SSH target, not the server.
  const connectionId = repo?.connectionId ?? getConnectionIdFromState(state, args.worktreeId)
  return launchTargets.resolveAgentResumeLaunchTarget({
    projectRuntime,
    connectionId,
    executionHostId,
    worktreePath: worktree?.path,
    terminalWindowsShell: state.settings?.terminalWindowsShell,
    tabShellOverride: args.shellOverride,
    remotePlatform: launchTargets.resolveSshHostReportedPlatform(
      state,
      executionHostId,
      runtimeEnvironmentIdUnlessTwin(state, args.worktreeId),
      connectionId
    ),
    runtimeHostPlatform: launchTargets.resolveRuntimeHostReportedPlatform(
      readRuntimeStatuses(),
      executionHostId
    ),
    runtimeHostTerminalWindowsShell: launchTargets.resolveRuntimeHostTerminalWindowsShell(
      readRuntimeStatuses(),
      executionHostId
    )
  })
}
