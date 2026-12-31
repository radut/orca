import type {
  AgentProviderSessionMetadata,
  SleepingAgentLaunchConfig
} from '../../../../../shared/agent-session/lifecycle/agent-session-resume'
import type { TuiAgent } from '../../../../../shared/agent-launch/catalog/tui-agent'
import type { AccountRestartAgent } from '@/store/terminals/terminal-contracts'
import type { LocalRuntimeProjectLookup } from '@/runtime/hosts/preflight/local-preflight-context'
import type { ProjectExecutionRuntimeResolution } from '../../../../../shared/execution-host/project-execution-runtime'

/** An in-place pane restart's startup: the pane's shell runs `command` once it is ready. */
export type PaneAgentRestartStartup = {
  command: string
  startupCommandDelivery: 'shell-ready'
  launchAgent: TuiAgent
  env?: Record<string, string>
  launchConfig?: SleepingAgentLaunchConfig
  resumeProviderSession?: AgentProviderSessionMetadata
}

export type AgentAccountRestartStartup = PaneAgentRestartStartup & {
  launchAgent: AccountRestartAgent
}

export type AccountRestartStartupLookupCache = {
  projectLookup: LocalRuntimeProjectLookup
  projectRuntimeByWorktreeId: Map<string, ProjectExecutionRuntimeResolution | undefined>
}

export type AccountRestartPane = {
  tabId: string
  leafId: string
  worktreeId: string
  shellOverride?: string
  /** Pre-located tab startupCwd (normalized as string | null) to skip per-candidate tabs.find scans. */
  startupCwd?: string | null
  /** Optional per-pass index cache for bulk freshness evaluation in O(N + R + P). */
  lookupCache?: AccountRestartStartupLookupCache
}

export type AccountRestartTarget = Pick<AccountRestartPane, 'worktreeId' | 'shellOverride'>
