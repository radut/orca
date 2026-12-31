import type {
  AgentSessionReloadPart,
  AgentSessionSkillReloadResult
} from '../../../../shared/agent-session/options/protocol/agent-session-skill-reload'
import type { ClaudeSession } from '../claude-structured-session-state'
import { refreshClaudeMcpSkills } from './claude-mcp-skill-session'

const RELOAD_TIMEOUT_MS = 10_000

async function reloadPart(
  read: ((options: { timeoutMs: number }) => Promise<number>) | undefined
): Promise<AgentSessionReloadPart> {
  try {
    if (!read) {
      return { status: 'failed' }
    }
    return { status: 'reloaded', count: await read({ timeoutMs: RELOAD_TIMEOUT_MS }) }
  } catch (error) {
    console.warn('[claude-reload] reload request failed', error)
    return { status: 'failed' }
  }
}

/** `/reload` in a running chat; its `commands_changed` frame refreshes the `/` menu. */
export async function reloadClaudeSkills(
  session: ClaudeSession | undefined
): Promise<AgentSessionSkillReloadResult> {
  const connection = session?.connection
  if (!session || !connection || connection.closed) {
    return { status: 'not-running' }
  }
  // Styles first: their reload drops the CLI's markdown scan cache that skills are read through.
  const outputStyles = await reloadPart(connection.reloadOutputStyles)
  const skills = await reloadPart(connection.reloadSkills)
  // MCP servers' skills can list slowly; the reload's answer doesn't wait for them.
  void refreshClaudeMcpSkills(session).catch((error: unknown) =>
    console.warn('[claude-reload] MCP skill refresh failed', error)
  )
  return { status: 'reloaded', skills, outputStyles }
}
