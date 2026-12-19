import type {
  PermissionMode,
  Query,
  SDKControlInterruptResponse
} from '@anthropic-ai/claude-agent-sdk'
import type { createClaudeReloadControls } from './claude-agent-sdk-reload-requests'
import type { ClaudeControlOptions, ClaudeMcpControls } from './claude-agent-sdk-control-requests'

export type ClaudeControlSurface = Partial<ReturnType<typeof createClaudeReloadControls>> & {
  interrupt: (
    options?: ClaudeControlOptions & { cancelQueued?: boolean }
  ) => Promise<SDKControlInterruptResponse | undefined>
  /** True only when the CLI confirms it withdrew that message before it ran. */
  cancelAsyncMessage: (uuid: string, options?: ClaudeControlOptions) => Promise<boolean>
  setModel: (model: string | undefined, options?: ClaudeControlOptions) => Promise<void>
  setPermissionMode: (mode: PermissionMode, options?: ClaudeControlOptions) => Promise<void>
  applyFlagSettings: (
    settings: Parameters<Query['applyFlagSettings']>[0],
    options?: ClaudeControlOptions
  ) => Promise<void>
  stopTask: (taskId: string, options?: ClaudeControlOptions) => Promise<void>
  /** The blocking subagent or command started by `toolUseId` returns at once and keeps running. */
  backgroundTask: (toolUseId: string, options?: ClaudeControlOptions) => Promise<boolean>
  supportedModels: (options?: ClaudeControlOptions) => Promise<unknown[]>
  mcpServerStatus: () => ReturnType<Query['mcpServerStatus']>
  /** Initialization is untimed; child exit closes the query. */
  initializationResult: () => Promise<unknown>
  getSettings: (options?: ClaudeControlOptions) => Promise<unknown>
  /** The `/context` breakdown; older CLIs reject the request and the caller shows nothing. */
  getContextUsage: (options?: ClaudeControlOptions) => Promise<unknown>
  /** Names `sessionId` as the user's rename; refused once the CLI has moved to another session. */
  renameSession: (title: string, sessionId: string, options?: ClaudeControlOptions) => Promise<void>
  /** The `/mcp` panel's requests; test connections leave it out. */
  mcp?: ClaudeMcpControls
  /** Stops or restarts the CLI generating prompt suggestions; a new process starts unpaused. */
  setPromptSuggestionsPaused?: (paused: boolean, options?: ClaudeControlOptions) => Promise<void>
}
