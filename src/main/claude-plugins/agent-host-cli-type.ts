/** The agent CLI, env and account a new chat on this host runs. */
export type AgentHostCli = {
  command: string
  prefixArgs: string[]
  env: Record<string, string>
  /** Claude: its config dir when not the default; Codex: its CODEX_HOME. */
  accountHome: string | null
}
