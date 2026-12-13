import type { AgentStartupPlanInputs } from '../../shared/agent-launch/startup/agent-startup-plan-inputs'
import {
  resolveStartupShell,
  type AgentStartupShell
} from '../../shared/agent-launch/startup/tui-agent-startup-shell'
import type { TuiAgent } from '../../shared/agent-launch/catalog/tui-agent'
import { tuiAgentArgsBypassPermissions } from '../../shared/agent-launch/choices/tui-agent-launch-defaults'
import { YOLO_TUI_AGENT_ENV } from '../../shared/agent-launch/permissions/tui-agent-permissions'
import {
  agentPermissionArgs,
  readLaunchPermissionChoice
} from '../../shared/agent-launch/permissions/tui-agent-permission-choice'
import { agentArgsSetPermission } from '../../shared/agent-launch/permissions/agent-permission-args'
import { permissionEnvNameMatches } from '../../shared/agent-launch/permissions/agent-permission-env'
import {
  assertManagedAgentAllowed,
  isBypassPermissionsBlockedByPolicy,
  ManagedPolicyRefusalError,
  managedBypassRefusal
} from '../orca-profiles/managed-policy/managed-runtime-policy'

const NON_BYPASS_CHOICES = ['ask', 'accept-edits', 'auto'] as const

type ManagedLaunchCheck = {
  agent: TuiAgent
  /** Command lines or argument strings the agent will start with. */
  texts: readonly (string | null | undefined)[]
  env: Readonly<Record<string, string>> | undefined
  platform: NodeJS.Platform
  shell: AgentStartupShell | undefined
  /** Session options compile a permission choice into flags after this check runs. */
  sessionOptions?: Readonly<Record<string, unknown>> | null
}

/** Flags beyond Orca's own non-bypass choices could be any bypass alias, so policy refuses them. */
function setsCustomPermission(agent: TuiAgent, text: string): boolean {
  const remaining = NON_BYPASS_CHOICES.map((choice) => agentPermissionArgs(agent, choice))
    .filter((args) => args.length > 0)
    .reduce((rest, args) => rest.split(args).join(' '), text)
  return agentArgsSetPermission(agent, remaining)
}

export function agentLaunchExceedsManagedPermissions(check: ManagedLaunchCheck): boolean {
  if (!isBypassPermissionsBlockedByPolicy()) {
    return false
  }
  const { agent, platform } = check
  if (readLaunchPermissionChoice(check.sessionOptions) === 'full-access') {
    return true
  }
  const shell = resolveStartupShell(platform, check.shell)
  const bypassEnv = Object.entries(YOLO_TUI_AGENT_ENV[agent] ?? {}).some(([name, value]) =>
    Object.entries(check.env ?? {}).some(
      ([key, given]) =>
        permissionEnvNameMatches(key, name, platform) &&
        given.trim().toLowerCase() === value.toLowerCase()
    )
  )
  const bypassArgs = check.texts.some(
    (text) =>
      typeof text === 'string' &&
      text.trim().length > 0 &&
      (tuiAgentArgsBypassPermissions(agent, text, shell) || setsCustomPermission(agent, text))
  )
  return bypassEnv || bypassArgs
}

export function assertAgentLaunchWithinManagedPermissions(check: ManagedLaunchCheck): void {
  if (agentLaunchExceedsManagedPermissions(check)) {
    throw new ManagedPolicyRefusalError(managedBypassRefusal(check.agent))
  }
}

/** The launch-input fields every startup and resume plan carries. */
type PlannedLaunch = Pick<
  AgentStartupPlanInputs,
  'agent' | 'cmdOverrides' | 'agentArgs' | 'agentEnv' | 'platform' | 'shell' | 'sessionOptions'
>

export function plannedLaunchCheck(inputs: PlannedLaunch): ManagedLaunchCheck {
  return {
    agent: inputs.agent,
    texts: [inputs.cmdOverrides[inputs.agent], inputs.agentArgs],
    env: inputs.agentEnv,
    platform: inputs.platform,
    shell: inputs.shell,
    sessionOptions: inputs.sessionOptions
  }
}

export function assertTuiLaunchWithinManagedPermissions(inputs: PlannedLaunch): void {
  assertAgentLaunchWithinManagedPermissions(plannedLaunchCheck(inputs))
}

/** A caller-built agent command (desktop PTY spawn, RPC terminal.create) gets both checks. */
export function assertCallerAgentLaunchAllowed(
  launch: {
    launchAgent?: TuiAgent
    command?: string
    env?: Readonly<Record<string, string>>
  },
  platform: NodeJS.Platform
): void {
  if (!launch.launchAgent) {
    return
  }
  assertManagedAgentAllowed(launch.launchAgent)
  assertAgentLaunchWithinManagedPermissions({
    agent: launch.launchAgent,
    texts: [launch.command],
    env: launch.env,
    platform,
    shell: undefined
  })
}
