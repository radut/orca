import type { TerminalWorkspaceLaunchScope } from '../../orchestration/terminal-authority/structured-sessions/runtime-legacy-worker-terminal-recovery-types'
import type { buildWorktreeStartupForAgent } from './runtime-worktree-agent-startup'

/** What a caller adds to an agent's workspace startup beyond its agent, prompt and preferences. */
export type StartupForAgentInputs = {
  agentArgs?: string | null
  sessionOptions?: Parameters<typeof buildWorktreeStartupForAgent>[0]['sessionOptions']
  extraAgentArgs?: string
  suppressStartupUpdatePrompt?: boolean
  launchSource?: string
  onPromptCarry?: (carried: boolean) => void
  forceLine?: true
  accountEnv?: Record<string, string>
  baseRef?: string | undefined
  /** The existing workspace it starts in; absent is a new workspace of `repo`. */
  launchScope?: TerminalWorkspaceLaunchScope
}
