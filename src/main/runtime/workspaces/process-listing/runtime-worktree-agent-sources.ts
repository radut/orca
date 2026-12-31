import { collectRuntimeWorktreePtyAgentSources } from './runtime-worktree-pty-agent-sources'
import type { RuntimeWorktreeAgentSource } from './runtime-worktree-agent-source'

export type RuntimeWorktreeAgentSourcesArgs = Parameters<
  typeof collectRuntimeWorktreePtyAgentSources
>[0]

/** One admitted roster for row and worktree-status projection. */
export function collectRuntimeWorktreeAgentSources(
  args: RuntimeWorktreeAgentSourcesArgs
): ReadonlyMap<string, RuntimeWorktreeAgentSource> {
  const sources = new Map<string, RuntimeWorktreeAgentSource>()
  for (const source of collectRuntimeWorktreePtyAgentSources(args)) {
    sources.set(source.paneKey, source)
  }
  return sources
}
