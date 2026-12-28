import {
  agentSessionExecutionLocationsEqual,
  type AgentSessionExecutionLocation
} from '../../../../shared/agent-session/lifecycle/agent-session-record'

/** A fork may open in another worktree, but its agent's saved chat must stay on the same machine. */
export function forkStaysOnSourceHost(
  source: AgentSessionExecutionLocation,
  fork: AgentSessionExecutionLocation
): boolean {
  return source.executionHostId === fork.executionHostId && source.wslDistro === fork.wslDistro
}

/** The new worktree's folder when a fork opens outside its source's own; undefined when it stays there. */
export async function forkDestinationCwd(
  source: AgentSessionExecutionLocation,
  input: { location: AgentSessionExecutionLocation },
  deps: { resolveWorkspacePath?: (workspaceId: string) => Promise<string> },
  name: string,
  fail: (message: string, reason: 'launchFolderMissing') => never
): Promise<string | undefined> {
  if (agentSessionExecutionLocationsEqual(source, input.location)) {
    return undefined
  }
  const cwd = await deps.resolveWorkspacePath?.(input.location.workspaceId).catch(() => undefined)
  return (
    cwd ??
    fail(
      `${name} could not open the new worktree. Open it again and try again.`,
      'launchFolderMissing'
    )
  )
}
