/** Per-repo OS sandbox for agent launches; absent means agents run unsandboxed. */
export type AgentSandboxPolicy = { network: AgentSandboxNetwork }

/** `local-only` keeps loopback on macOS; Linux has no host loopback inside a new network namespace. */
export type AgentSandboxNetwork = 'allow' | 'local-only'

export function sanitizeAgentSandboxPolicy(value: unknown): AgentSandboxPolicy | undefined {
  if (!value || typeof value !== 'object') {
    return undefined
  }
  const network = 'network' in value ? value.network : undefined
  return network === 'allow' || network === 'local-only' ? { network } : undefined
}
