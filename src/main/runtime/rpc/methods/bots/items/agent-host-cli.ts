import { requireLegacyAgentSessionAccountHome } from '../../../../../../shared/agent-session/lifecycle/accounts/agent-session-account-home'
import { claudeConfigDirEnvPatch } from '../../../../../claude/structured/launch/claude-config-dir-pin'
import { structuredAgentHostLaunchSources } from '../../../../agent-session/launch/structured-agent-launch-support'
import { structuredAgentRuntimeMetadata } from '../../../../agent-session/installation/structured-agent-runtime-metadata'
import type { OrcaRuntimeService } from '../../../../orca-runtime'
import { InvalidArgumentError } from '../../../core'

export type AgentHostCli = {
  command: string
  prefixArgs: string[]
  env: Record<string, string>
  /** Claude: its config dir when not the default; Codex: its CODEX_HOME. */
  accountHome: string | null
}

/** The agent CLI, env and account a new chat on this host runs for Claude Code and Codex. */
export async function resolveAgentHostCli(
  runtime: OrcaRuntimeService,
  agent: 'claude' | 'codex'
): Promise<AgentHostCli> {
  const release = new AbortController()
  try {
    const sources = await structuredAgentHostLaunchSources(agent, runtime, release.signal)
    const program = structuredAgentRuntimeMetadata(agent)?.chatProgram
    if (!program) {
      throw new InvalidArgumentError(`${agent} isn't available on this computer.`)
    }
    const { command, prefixArgs, env } = await program.resolve(sources.env, sources.commandSettings)
    const home = requireLegacyAgentSessionAccountHome(sources.accountHome).path
    // As a chat's launch pins it: only a non-default home; the CLI then reads the config dir its env names.
    const cliEnv = agent === 'claude' ? { ...env, ...claudeConfigDirEnvPatch(home, { env }) } : env
    return {
      command,
      prefixArgs: [...prefixArgs],
      env: cliEnv,
      accountHome: agent === 'claude' ? cliEnv.CLAUDE_CONFIG_DIR?.trim() || null : home
    }
  } finally {
    release.abort()
  }
}
